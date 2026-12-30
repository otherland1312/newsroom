"""Kinds of items and their actions, as files (R-ARC-9)."""
import shutil

import pytest
from newsroom import items
from test_background import V


@pytest.fixture()
def files(tmp_path, monkeypatch):
    for d in ("kinds", "actions"):
        shutil.copytree(items.HERE / d, tmp_path / d)
    monkeypatch.setattr(items, "HERE", tmp_path)
    items.all_.cache_clear()
    yield tmp_path
    items.all_.cache_clear()


def test_the_files_reach_the_page(client):
    """@relation(R-ARC-9, scope=function)"""
    n = client.get(V + "/newsroom").json()
    assert n["kinds"]["arxiv"]["name"] == "arXiv paper" and n["kinds"]["arxiv"]["actions"] == n["kinds"]["paper"]["actions"]       # like = "paper"
    assert n["kinds"]["paper"]["tile"] == ["open", "discussion", "star"] and {"more-like-this", "hide"} <= set(n["kinds"]["paper"]["actions"]) and "model-files" in n["kinds"]["model"]["actions"] and not n["kinds"]["video"]["poster"]
    assert n["actions"]["notebooklm"]["do"] == "collect" and n["actions"]["discussion"]["needs"] == ["comments", "discussion"]
    assert items.kind("lobsters") == {**items.kind("article"), "name": "Lobsters"}


def test_the_example_of_the_guide(files):
    """@relation(R-ARC-9, scope=function)"""
    text = (items.Path(items.__file__).parent / "README.md").read_text()
    (files / "actions" / "alphaxiv.toml").write_text(text.split("```toml\n")[1].split("```")[0])
    p = files / "kinds" / "paper.toml"
    p.write_text(p.read_text().replace('actions = ["open",', 'actions = ["open", "alphaxiv",'))
    a = items.all_()
    assert a["kinds"]["hf"]["actions"][1] == "alphaxiv" and a["actions"]["alphaxiv"]["needs"] == ["arxiv"]


@pytest.mark.parametrize("name,text,said", [
    ("actions/x.toml", 'label = "X"\ndo = "dance"', "must be one of"), ("actions/x.toml", 'label = "X"\ndo = "link"', "url is missing"), ("actions/x.toml", 'label = "X"\ndo = "link"\nurl = "javascript:alert(1)"', "begins with https"),
    ("actions/x.toml", 'label = "X"\ndo = "copy"\ntext = "{password}"', "no field password"), ("actions/x.toml", 'label = "X"\ndo = "room"\nkey = "s"', "used already"), ("actions/x.toml", 'label = "X"\ndo = "room"\ncolour = "red"', "not known"),
    ("actions/x.toml", "label = ", "x.toml"), ("kinds/x.toml", 'like = "nothing"', "leads nowhere"), ("kinds/x.toml", 'like = "x"', "leads nowhere"), ("kinds/x.toml", 'like = "paper"\ntile = ["fly"]', "no action"), ("kinds/x.toml", 'name = "X"', "is missing")])
def test_mistakes_are_named(files, name, text, said):
    """@relation(R-ARC-9, scope=function)"""
    (files / name).write_text(text)
    with pytest.raises(items.Wrong, match=said) as ex:
        items.all_()
    assert name in str(ex.value)
