"""Phase 1 integration: JSONL → DB → analytics API endpoints, end-to-end."""

import tempfile
from pathlib import Path

import pytest
from httpx import AsyncClient, ASGITransport

from agent_decoder.db import Database
from agent_decoder.models import Project
from agent_decoder.parser import parse_session

FIXTURE = Path(__file__).parent.parent / "fixtures" / "session_with_usage.jsonl"


async def _seed_db(db_path: Path) -> str:
    """Parse fixture → DB. Returns the session ID."""
    project = Project(
        id="integ-proj",
        display_name="Integration",
        raw_path="-integ",
        data_source="test",
    )
    session, messages = parse_session(FIXTURE)
    session.project_id = project.id
    async with Database(db_path) as db:
        await db.init_schema()
        await db.upsert_project(project)
        await db.upsert_session(session)
        await db.upsert_messages(messages)
    return session.id


async def test_tokens_endpoint_returns_correct_totals():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            r = await client.get(f"/api/analytics/sessions/{session_id}/tokens")
    assert r.status_code == 200
    data = r.json()
    assert data["input_tokens"] == 32  # 12 + 20
    assert data["output_tokens"] == 5  # 3 + 2
    assert data["cache_creation_tokens"] == 100
    assert data["cache_read_tokens"] == 50
    assert data["total"] == 187  # 32 + 5 + 100 + 50


async def test_phase2_cost_endpoint_returns_nonzero_for_known_model():
    """Parse usage fixture, call cost route, expect non-zero total for sonnet."""
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            r = await client.get(f"/api/analytics/sessions/{session_id}/cost")
    assert r.status_code == 200
    data = r.json()
    assert len(data["models"]) >= 1
    assert data["models"][0]["model"] == "claude-sonnet-4-6"
    assert data["total_usd"] > 0
    assert data["pricing_known"] is True


async def test_phase2_pricing_table_contains_sonnet():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            r = await client.get("/api/pricing")
    assert r.status_code == 200
    data = r.json()
    models = [m["model"] for m in data["models"]]
    assert any("sonnet" in m for m in models)


async def test_prompts_endpoint_returns_ranked_list():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            r = await client.get(f"/api/analytics/sessions/{session_id}/prompts")
    assert r.status_code == 200
    prompts = r.json()
    assert len(prompts) == 2
    # Ranked descending by total
    assert prompts[0]["total"] >= prompts[1]["total"]
    # Verify the higher-total prompt has the cache tokens
    top = prompts[0]
    assert top["cache_creation_tokens"] == 100
    assert top["cache_read_tokens"] == 50


async def test_index_changes_do_not_recompute_corpus_analytics(monkeypatch):
    """A live agent changes the index constantly; each change must not trigger
    another whole-corpus aggregation."""
    from agent_decoder import server
    from agent_decoder.config import load_config

    calls = 0
    compute = server.analytics_fast.compute_bundle

    async def counting(conn):
        nonlocal calls
        calls += 1
        return await compute(conn)

    monkeypatch.setattr(server.analytics_fast, "compute_bundle", counting)
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = server.create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            for i in range(5):
                async with Database(db_path) as db:
                    await db.execute(
                        "UPDATE sessions SET file_mtime = ? WHERE id = ?",
                        (1000.0 + i, session_id),
                    )
                    await db.commit()
                assert (await client.get("/api/analytics/daily")).status_code == 200
    assert calls == 1


async def test_session_list_caps_long_titles():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        async with Database(db_path) as db:
            await db.execute(
                "UPDATE sessions SET title = ? WHERE id = ?", ("x" * 5000, session_id)
            )
            await db.commit()
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            rows = (await client.get("/api/sessions")).json()
    assert [len(r["title"]) for r in rows] == [200]


async def test_session_list_can_return_only_named_sessions():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            hit = await client.get("/api/sessions", params={"ids": session_id})
            miss = await client.get("/api/sessions", params={"ids": "other"})
    assert [r["id"] for r in hit.json()] == [session_id]
    assert miss.json() == []


@pytest.mark.parametrize(
    "columns, tables",
    [
        (  # search ordering
            "m.timestamp",
            "messages_fts_map m0 JOIN messages m {i} ON m.id = m0.message_id",
        ),
        (  # analytics
            "m.timestamp, m.session_id, m.model, m.is_sidechain, m.input_tokens, "
            "m.output_tokens, m.cache_creation_tokens, m.cache_read_tokens, "
            "p.role, p.is_meta",
            "messages m {i} LEFT JOIN messages p {i} ON m.parent_id = p.id",
        ),
    ],
)
async def test_facts_index_spares_reading_message_rows(columns, tables):
    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        await _seed_db(db_path)
        async with Database(db_path) as db:
            await db.ensure_facts_index()
            tables = tables.format(i="INDEXED BY idx_messages_facts")
            async with db._conn.execute(
                f"EXPLAIN QUERY PLAN SELECT {columns} FROM {tables}"
            ) as cur:
                plan = " ".join([r["detail"] for r in await cur.fetchall()])
    assert plan.count("COVERING INDEX idx_messages_facts") == tables.count("INDEXED")


async def test_session_detail_limit_returns_the_newest_messages():
    from agent_decoder.config import load_config
    from agent_decoder.server import create_app

    with tempfile.TemporaryDirectory() as tmp:
        db_path = Path(tmp) / "test.db"
        session_id = await _seed_db(db_path)
        app = create_app(load_config(), db_path)
        async with AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as client:
            url = f"/api/sessions/{session_id}"
            full = (await client.get(url)).json()
            tail = (await client.get(url, params={"limit": 1})).json()
            whole = (await client.get(url, params={"limit": 1000})).json()
    assert len(full["messages"]) > 1
    assert tail["messages"] == full["messages"][-1:]
    assert tail["total_message_count"] == len(full["messages"])
    assert whole == full
