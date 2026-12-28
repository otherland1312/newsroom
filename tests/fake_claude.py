"""A simulated Claude: speaks the streaming form of the Messages interface. Starts with: python fake_claude.py PORT"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

seen = []
IDEA = 'A card. <idea title="A checker for handovers">\n## Idea\nTest handovers, see https://example.org/x.\n## Smallest first step\nTen of them.\n</idea> Save it if you like it.'

POSTER = '''<poster title="How a tested agent works"><style>.g{display:grid;grid-template-columns:repeat(12,1fr);gap:32px}.g>*{min-width:0}h1{font-size:clamp(34px,5vw,84px)}@media(max-width:900px){.g{display:block}}</style><h1>Can an agent test itself?</h1><p>It says so on page 1, and <a data-source="figure:0">the figure</a> shows it. <button id="d" data-ask="What does page 1 leave out?">What is left out?</button></p><div class="g"><section style="grid-column:span 8"><h2>The test comes last</h2><svg viewBox="0 0 800 300" width="100%"><rect width="500" height="120" fill="var(--c1)"/><text x="10" y="200" font-size="20" fill="var(--ink)">illustration, invented values</text></svg><img id="f" src="figure:0" alt="From the source"></section><section style="grid-column:span 4"><h2>Try it</h2><label>Steps <input id="n" type="range" max="9" value="3"></label><p id="r"></p><button id="b">Ask Claude</button><details><summary>Why last?</summary>Because of this.</details></section></div>
<script>document.querySelector('#b').onclick = () => ask('Why does the test come last?'); fetch('/api/v1/newsroom').then(() => 'OPEN', () => 'closed').then(x => document.querySelector('#r').textContent = 'newsroom ' + x)</script></poster>'''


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
        if isinstance(doc, str) or "source" not in doc:      # a question without documents: the search for a room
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
        try_out = """<h2>A drawing</h2><p id="r">?</p><label>Speed <input id="v" type="range" min="0" max="9" value="4"></label><svg width="300" height="80"><rect width="300" height="80" fill="var(--c1)"/></svg><img id="f" src="figure:0"><button id="b" onclick="ask('Why so fast?')">Ask</button>
<script>const o = [], t = (n, f) => Promise.resolve().then(f).then(() => o.push(n + ' OPEN'), () => o.push(n + ' closed'));
Promise.all([t('api', () => fetch('/api/v1/newsroom')), t('web', () => fetch('https://example.org/')), t('page', () => parent.document.body), t('store', () => localStorage.length), t('three', () => { if (!(new THREE.Vector3(1, 0, 0).length() === 1)) throw 1 })]).then(() => { document.querySelector('#r').textContent = o.join(', '); ask(o.join(', ')) })</script>"""
        if "look it up" in q:
            send("content_block_start", index=0, content_block={"type": "text", "text": ""})
            send("content_block_delta", index=0, delta={"type": "text_delta", "text": "I will look."})
            send("content_block_stop", index=0)
            send("content_block_start", index=1, content_block={"type": "server_tool_use", "id": "srvtoolu_1", "name": "web_search", "input": {}})
            for x in ('{"query": "agent ', 'benchmark"}'):
                send("content_block_delta", index=1, delta={"type": "input_json_delta", "partial_json": x})
            send("content_block_stop", index=1)
            send("content_block_start", index=2, content_block={"type": "web_search_tool_result", "tool_use_id": "srvtoolu_1", "content": []})
            send("content_block_stop", index=2)
            n = 3
        web = {"type": "web_search_result_location", "url": "https://www.good.org/a", "title": "Good page", "encrypted_index": "x", "cited_text": "It is new."}
        if 'take away from this' in q:
            change = 'An agent was tested by another one.\n\n- It passed the test.\n- The test came last.\n\nBe careful: it was one test.'
        else:
            change = 'I moved the test up. <poster><replace><old><h2>Try it</h2></old><new><h2>Try it first</h2></new></replace></poster>' if 'rearrange' in q else 'Not possible so. <poster><replace><old>nowhere</old><new></new></replace></poster>' if 'misfit' in q and 'Make the poster' not in q else ''
        if '<takeaway>' in q:
            change = '<takeaway>\nPrepared.\n</takeaway>\n' + POSTER
        if 'make the poster in full' in q:
            change = POSTER.replace('</script></poster>', '</script><p>In full.</p></poster>')
        for text, c in ((change, None),) if change else ((POSTER if "to be different" not in q else POSTER.replace("test itself", "check itself"), None),) if "the poster" in q and "half" not in q else (('<poster title="x"><h2>One</h2>', None),) if "the poster" in q else ((IDEA, None),) if "an idea" in q else (("Someone else found it too (https://www.good.org/a).", web),) if "look it up" in q else ((f'Look here. <show title="A drawing">{try_out}</show> And a figure: <show figure="0" title="From the source"/> Move the speed.', None),) if "show me" in q else (('Here it is. <show discussion="here" by="bob"/> Look at bob.', None),) if "discussion" in q else (('<show title="Broken"><script>nothing.there()</script></show>', None),) if "broken" in q else ((f"Read this {marks[0]} and that {marks[1]}. Not this [[00000000]].", None),) if marks else ((f"In one sentence: this answers “{q[:40]}” <b>safely</b>.\n\n- It has ", None), ("a cited claim", cite), (".\n- And an end.", None)):
            send("content_block_start", index=n, content_block={"type": "text", "text": "", **({"citations": []} if c else {})})
            size = max(12, len(text) // 40)
            for k in range(0, len(text), size):
                send("content_block_delta", index=n, delta={"type": "text_delta", "text": text[k:k + size]})
            if c:
                send("content_block_delta", index=n, delta={"type": "citations_delta", "citation": c})
            send("content_block_stop", index=n)
            n += 1
        send("message_delta", delta={"stop_reason": "refusal" if "refuse" in q else "end_turn", "stop_sequence": None}, usage={**usage, "output_tokens": 500, **({"server_tool_use": {"web_search_requests": 1, "web_fetch_requests": 0}} if "look it up" in q else {})})
        send("message_stop")


def serve(port=0):
    return ThreadingHTTPServer(("127.0.0.1", port), Fake)


if __name__ == "__main__":
    serve(int(sys.argv[1])).serve_forever()
