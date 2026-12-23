"""A simulated Claude: speaks the streaming form of the Messages interface. Starts with: python fake_claude.py PORT"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

seen = []


class Fake(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["content-length"])))
        seen.append({"key": self.headers.get("x-api-key") or (self.headers.get("authorization") or "")[7:], "beta": self.headers.get("anthropic-beta"), **body})
        q = body["messages"][-1]["content"]
        q = q if isinstance(q, str) else q[-1]["text"]
        if "wrong key" in q:
            self.send_response(401)
            self.send_header("content-type", "application/json")
            self.end_headers()
            return self.wfile.write(b'{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}')
        doc = body["messages"][0]["content"][0]
        if isinstance(doc, str):      # a question without documents: the search for a room
            doc = {"source": {"type": "text", "data": ""}, "title": ""}
        if doc["source"]["type"] == "text":
            cite = {"type": "char_location", "cited_text": doc["source"]["data"][:80], "document_index": 0, "document_title": doc["title"], "start_char_index": 0, "end_char_index": 80, "file_id": None}
        else:
            cite = {"type": "page_location", "cited_text": "Overview of the system.", "document_index": 0, "document_title": doc["title"], "start_page_number": 3, "end_page_number": 4, "file_id": None}
        self.send_response(200)
        self.send_header("content-type", "text/event-stream")
        self.end_headers()

        def send(t, **k):
            self.wfile.write(f"event: {t}\ndata: {json.dumps({'type': t, **k})}\n\n".encode())
            self.wfile.flush()
            time.sleep(0.01)
        usage = {"input_tokens": 1000, "cache_creation_input_tokens": 10000, "cache_read_input_tokens": 0, "output_tokens": 1}
        send("message_start", message={"id": "msg_1", "type": "message", "role": "assistant", "model": body["model"], "content": [], "stop_reason": None, "stop_sequence": None, "usage": usage})
        n = 0
        import re
        marks = re.findall(r"\[\[[0-9a-f]{8}\]\]", doc["source"].get("data", ""))[:2] if "marks" in q else []
        for text, c in ((f"Read this {marks[0]} and that {marks[1]}. Not this [[00000000]].", None),) if marks else ((f"In one sentence: this answers “{q[:40]}” <b>safely</b>.\n\n- It has ", None), ("a cited claim", cite), (".\n- And an end.", None)):
            send("content_block_start", index=n, content_block={"type": "text", "text": "", **({"citations": []} if c else {})})
            for k in range(0, len(text), 12):
                send("content_block_delta", index=n, delta={"type": "text_delta", "text": text[k:k + 12]})
            if c:
                send("content_block_delta", index=n, delta={"type": "citations_delta", "citation": c})
            send("content_block_stop", index=n)
            n += 1
        send("message_delta", delta={"stop_reason": "refusal" if "refuse" in q else "end_turn", "stop_sequence": None}, usage={**usage, "output_tokens": 500})
        send("message_stop")


def serve(port=0):
    return ThreadingHTTPServer(("127.0.0.1", port), Fake)


if __name__ == "__main__":
    serve(int(sys.argv[1])).serve_forever()
