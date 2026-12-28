# How to use another model

The newsroom works without a model. With one, you can ask questions, get posters and build deep dives. Which model it is, is up to you.

| You have | What to do |
|---|---|
| A Claude plan or an API key of Anthropic | On the server: `./server.sh claude` |
| A model on your own computer, with Ollama, LM Studio, llama.cpp or vLLM | On the server: `./server.sh model`, with the address of that program |
| A key of OpenAI, Mistral, OpenRouter or another service with a "chat completions" interface | On the server: `./server.sh model`, with the address of the service |
| Something else | Write one file, see below |

## What is different from Claude

| | Claude | Other models, through `openai_compatible` |
|---|---|---|
| Questions, summaries, posters, deep dives, ideas | Yes | Yes. How good they are depends on the model |
| Quotes with the page, to check an answer | Yes | No |
| Search on the web | Yes | No. A deep dive then searches only the libraries |
| PDFs | With their figures | Their text |
| Pictures that you show | Yes | When you set `AI_IMAGES=1` |
| Posters prepared for the list of the day | With a plan | No. They are made when you open an item |

Posters and the stage need a model that writes good HTML and can take long texts. A small local model answers simple questions, but its posters are often poor.

**Ollama:** it cuts long texts without a word when its context is small. Start it with a larger one, for example `OLLAMA_CONTEXT_LENGTH=32000`, and give the newsroom the same number.

## Write your own

One file in this folder is one kind of service. The newsroom finds it at the next start. This is a complete one, that only repeats what you say:

```python
"""A model that repeats the question."""
from . import End, Message, Part, Text

NAME, PLAN, SEARCH = "Echo", False, False


def found_by(key):
    return key.startswith("echo-")


ready = found_by


def paid():
    return False


def stream(system, talk, search, effort, most, wait):
    last = talk[-1]["content"]
    yield Message()
    yield Part()
    yield Text("You said: " + (last if isinstance(last, str) else last[-1]["text"]))
    yield End("echo-1", "", 0)
```

A test runs exactly this text, so it stays correct.

- `NAME`: how the page calls the model. `AI_NAME` changes it.
- `SEARCH`: it can search the web. Then `stream` gets `search=True` when it may.
- `PLAN`: it belongs to a plan with limits. Then the file also needs `used()`, see [`claude_code.py`](claude_code.py).
- `found_by(key)`: this service knows the key as its own. Without that, set `AI_SERVICE` to the name of the file.
- `ready(key)`: everything that is needed is there.
- `paid()`: each answer costs money, and `End` tells how much. Then the monthly limit counts.
- `stream(...)`: asks, and gives the events of [`__init__.py`](__init__.py) while the answer comes. `talk` has the form of the Messages interface of Anthropic, with text, pictures and documents. When something fails, raise `Failed` with a sentence for the reader.
