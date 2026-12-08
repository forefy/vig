// A few statements to start from, as plain SQL over the tables. They run
// over every build the views hold; a picked build narrows the views, so a
// statement never names a target. A join between two tables keeps to one
// build by joining on `target` too, since two builds can index the same
// repository.

export type Starter = { label: string; sql: string }

// A sink by its last name (`db.Query`, `query.Exec`, `eval`) or a known
// full name (`exec.Command`, `os.system`); `query.Limit`, `r.URL.Query()`
// and `executeCommand` are not.
const SINK = "'(?i)(^|[._])(exec|execsync|execfile|execute|eval|spawn|spawnsync|system|popen|query|queryrow|querycontext|queryrowcontext|raw|rawquery|deserialize|unserialize|loads)$|(^|\\.)(exec\\.command(context)?|subprocess\\.(run|call|check_output|popen)|os\\.system|yaml\\.load|pickle\\.load)$'"
// What the last-name rule catches by accident: `r.URL.Query`,
// `redirectURL.Query` and `u.Query` parse a query string, and gin's
// `c.Query` reads a request's parameter; they run nothing.
const NOT_SINK = "'(?i)(url|uri|(^|[._])(u|c|ctx))\\.query$'"
const sink = (col: string) => `regexp_matches(${col}, ${SINK}) AND NOT regexp_matches(${col}, ${NOT_SINK})`

// Where untrusted input starts, as one CTE the path starters share: a
// parameter typed as a request (net/http, gin, echo, fiber, the request
// types of JavaScript servers; a client's RoundTrip sends one), an untyped
// `req` or `request` in a file that imports a web framework (Flask's global
// one too), and the environment and the command line. Tests make up their
// own requests, so their files are left out. Each row says its kind.
const NOT_TEST = String.raw`'(_test\.go|_test\.py|(^|/)test_[^/]*\.py|\.(spec|test)\.[jt]sx?)$|(^|/)(tests?|e2e|cypress|testdata)/'`
const SOURCES = String.raw`sources AS (
  SELECT DISTINCT target, 'var:' || fn_id || '#' || name AS id, 'request' AS kind
  FROM (
    SELECT target, fn_id, path, unnest(params) AS p,
      regexp_extract(unnest(params), '^[\s*&.]*([A-Za-z_$][A-Za-z0-9_$]*)', 1) AS name
    FROM functions WHERE name <> 'RoundTrip'
  )
  WHERE name NOT IN ('', '_')
    AND regexp_matches(p, '^[\s*&.]*[A-Za-z_$][A-Za-z0-9_$]*\s*[:\s]')
    AND regexp_matches(p, '(^|[^A-Za-z0-9_])(http\.Request|gin\.Context|echo\.Context|fiber\.Ctx|fasthttp\.RequestCtx|Request|NextRequest|IncomingMessage|WebTriggerRequest|HttpRequest)([^A-Za-z0-9_]|$)')
    AND NOT regexp_matches(path, ${NOT_TEST})
  UNION
  SELECT DISTINCT f.target, f.src, 'request'
  FROM flows f JOIN imports i ON i.target = f.target AND i.repo = f.repo AND i.path = f.path
  WHERE regexp_matches(f.src, '^var:.*#(req|request)$')
    AND regexp_matches(i.module, '^(flask|werkzeug|django|starlette|fastapi|aiohttp|tornado|express|koa|fastify|hono|next|@forge/)')
    AND NOT regexp_matches(f.path, ${NOT_TEST})
  UNION
  SELECT target, 'call:' || call_id, CASE WHEN regexp_matches(lower(callee_name), 'env') THEN 'env' ELSE 'args' END
  FROM calls
  WHERE regexp_matches(callee_name, '^(os\.(Getenv|LookupEnv|getenv)|os\.environ\.get|(std::)?getenv|(std::)?env::(var|var_os|args)|flag\.(String|Int|Int64|Uint|Bool|Duration|Float64|Arg|Args)|[A-Za-z_.]*\.parse_args|parse_args)$')
    AND NOT regexp_matches(path, ${NOT_TEST})
)`

export const STARTERS: Starter[] = [
  {
    label: 'functions',
    sql: 'SELECT repo, path, qualname, line_start, is_handler\nFROM functions\nLIMIT 100;',
  },
  {
    label: 'handlers',
    sql: 'SELECT repo, path, qualname, line_start\nFROM functions\nWHERE is_handler\nORDER BY repo, path, line_start\nLIMIT 300;',
  },
  {
    label: 'names calls are given',
    sql: "SELECT arg, count(*) AS n\nFROM (SELECT unnest(args) AS arg FROM calls)\nWHERE arg LIKE '\"%\"'\nGROUP BY arg\nORDER BY n DESC\nLIMIT 300;",
  },
  {
    label: 'callers of a name',
    sql: "SELECT c.repo, c.path, c.line, c.callee_name, f.qualname AS caller, c.call_id\nFROM calls c\nLEFT JOIN functions f ON f.target = c.target AND f.fn_id = c.caller_fn\nWHERE c.callee_name LIKE '%Exec%'\nORDER BY c.repo, c.path, c.line\nLIMIT 200;",
  },
  {
    label: 'where an input goes',
    sql: String.raw`-- From every source at once, four steps on, each value reached once.
WITH RECURSIVE ${SOURCES}, reach USING KEY (target, id) AS (
  SELECT target, id, 0 AS step, CAST(NULL AS VARCHAR) AS parent, kind FROM sources
  UNION
  SELECT w.target, f.dst, w.step + 1, w.id, w.kind
  FROM reach w JOIN flows f ON f.target = w.target AND f.src = w.id
  WHERE w.step < 4
    AND NOT EXISTS (SELECT 1 FROM recurring.reach r WHERE r.target = w.target AND r.id = f.dst)
)
SELECT DISTINCT CASE WHEN sa.id IS NOT NULL THEN 'source:' || sa.kind || '@' || r.parent ELSE r.parent END AS src_id,
  CASE WHEN sb.id IS NOT NULL THEN 'source:' || sb.kind || '@' || r.id ELSE r.id END AS dst_id, 'flows' AS rel, r.kind, r.step
FROM reach r
LEFT JOIN sources sa ON sa.target = r.target AND sa.id = r.parent
LEFT JOIN sources sb ON sb.target = r.target AND sb.id = r.id
WHERE r.parent IS NOT NULL
ORDER BY r.step
LIMIT 400;`,
  },
  {
    label: 'a handler and what it reaches',
    sql:
      "WITH RECURSIVE start AS (\n  SELECT target, fn_id FROM functions WHERE is_handler AND qualname LIKE '%getConnected%'\n), reach AS (\n  SELECT target, 'fn:' || fn_id AS id, 0 AS hops FROM start\n  UNION ALL\n  SELECT r.target, e.dst_id, r.hops + 1 FROM reach r\n  JOIN edges e ON e.target = r.target AND e.rel = 'calls' AND e.src_id = r.id\n  WHERE r.hops < 2\n), fns AS (SELECT DISTINCT target, id FROM reach)\n" +
      "SELECT e.src_id, e.src_kind, e.dst_id, e.dst_kind, e.rel, e.confidence, e.evidence\nFROM edges e\nJOIN fns a ON a.target = e.target AND a.id = e.src_id\nJOIN fns b ON b.target = e.target AND b.id = e.dst_id\nWHERE e.rel = 'calls'\nUNION ALL\n" +
      `SELECT 'fn:' || c.caller_fn, 'function', 'sink:' || c.callee_name || '@' || c.repo || ':' || c.path || ':' || c.line, 'sink', 'sinks', 1.0, c.callee_name\nFROM calls c JOIN fns ON fns.target = c.target AND fns.id = 'fn:' || c.caller_fn\nWHERE ${sink('c.callee_name')}\nLIMIT 300;`,
  },
  {
    label: 'an input reaching a sink',
    sql: String.raw`-- Every sink a source reaches through the flows, with the source it
-- came from and how many steps it took, nearest first.
WITH RECURSIVE ${SOURCES}, sinks AS (
  SELECT target, 'call:' || call_id AS id FROM calls
  WHERE ${sink('callee_name')}
), reach USING KEY (target, id) AS (
  SELECT target, id, 0 AS step, id AS origin, kind FROM sources
  UNION
  SELECT w.target, f.dst, w.step + 1, w.origin, w.kind
  FROM reach w JOIN flows f ON f.target = w.target AND f.src = w.id
  WHERE w.step < 6
    AND NOT EXISTS (SELECT 1 FROM sinks s WHERE s.target = w.target AND s.id = w.id)
    AND NOT EXISTS (SELECT 1 FROM recurring.reach r WHERE r.target = w.target AND r.id = f.dst)
)
SELECT DISTINCT 'source:' || r.kind || '@' || r.origin AS src_id,
  'sink:' || c.callee_name || '@' || c.repo || ':' || c.path || ':' || c.line AS dst_id,
  'reaches' AS rel, r.kind, r.step AS steps
FROM reach r
JOIN sinks s ON s.target = r.target AND s.id = r.id
JOIN calls c ON c.target = r.target AND 'call:' || c.call_id = r.id
ORDER BY steps
LIMIT 400;`,
  },
  {
    label: 'shortest way to a sink',
    sql: String.raw`-- One search from every source at once, each node reached once and
-- carrying the way it came: every sink's way back to its nearest source
-- is its shortest.
WITH RECURSIVE ${SOURCES}, sinks AS (
  SELECT target, 'call:' || call_id AS id FROM calls
  WHERE ${sink('callee_name')}
), reach USING KEY (target, id) AS (
  SELECT target, id, 0 AS step, [id] AS way, kind FROM sources
  UNION
  SELECT w.target, f.dst, w.step + 1, list_append(w.way, f.dst), w.kind
  FROM reach w JOIN flows f ON f.target = w.target AND f.src = w.id
  WHERE w.step < 6
    AND NOT EXISTS (SELECT 1 FROM sinks s WHERE s.target = w.target AND s.id = w.id)
    AND NOT EXISTS (SELECT 1 FROM recurring.reach r WHERE r.target = w.target AND r.id = f.dst)
), found AS (
  SELECT r.target, r.way, r.kind FROM reach r JOIN sinks s ON s.target = r.target AND s.id = r.id
  ORDER BY r.step, r.id LIMIT 40
), hops AS (
  SELECT target, kind, i, len(way) - 1 AS last, way[i] AS a, way[i + 1] AS b
  FROM (SELECT *, unnest(range(1, len(way))) AS i FROM found)
), named AS (
  SELECT target, 'call:' || call_id AS id, callee_name || '@' || repo || ':' || path || ':' || line AS place FROM calls
)
SELECT DISTINCT
  CASE WHEN sa.id IS NOT NULL THEN 'source:' || sa.kind || '@' || h.a ELSE coalesce('call:' || na.place, h.a) END AS src_id,
  CASE WHEN sb.id IS NOT NULL THEN 'source:' || sb.kind || '@' || h.b ELSE coalesce(CASE WHEN h.i = h.last THEN 'sink:' ELSE 'call:' END || nb.place, h.b) END AS dst_id,
  'flows' AS rel, h.kind
FROM hops h
LEFT JOIN sources sa ON sa.target = h.target AND sa.id = h.a
LEFT JOIN sources sb ON sb.target = h.target AND sb.id = h.b
LEFT JOIN named na ON na.target = h.target AND na.id = h.a
LEFT JOIN named nb ON nb.target = h.target AND nb.id = h.b
LIMIT 400;`,
  },
  {
    label: "where a parser's input comes from",
    sql: String.raw`-- Back from every call that parses YAML, through the flows, keeping the
-- ways that start at a source. Change the parser pattern to ask it of
-- another library.
WITH RECURSIVE ${SOURCES}, y AS (
  SELECT DISTINCT target, repo, path FROM imports WHERE regexp_matches(lower(module), 'yaml')
), parses AS (
  SELECT c.target, 'call:' || c.call_id AS id
  FROM calls c JOIN y ON y.target = c.target AND y.repo = c.repo AND y.path = c.path
  WHERE regexp_matches(c.callee_name, '^(yaml|YAML|jsyaml|serde_yaml|YAMLParser)(\.|::)(Unmarshal|UnmarshalStrict|NewDecoder|load|safe_load|load_all|safe_load_all|full_load|unsafe_load|parse|parseString|parseDocument|parseAllDocuments|Load|LoadFile|LoadAll|from_str|from_slice|from_reader)$')
), pkgs AS (
  SELECT DISTINCT target, repo, path,
    coalesce(nullif(alias, ''), nullif(name, ''), regexp_extract(module, '([A-Za-z_][A-Za-z0-9_]*)(\.v[0-9]+)?$', 1)) AS name
  FROM imports
), back USING KEY (target, id) AS (
  SELECT target, id, 0 AS step, [id] AS way FROM parses
  UNION
  SELECT w.target, f.src, w.step + 1, list_prepend(f.src, w.way)
  FROM back w JOIN flows f ON f.target = w.target AND f.dst = w.id
  WHERE w.step < 12
    -- Not the parser's own object, nor a name that is a package, a
    -- function or a built-in rather than a value; Flask's request is
    -- imported and still the request.
    AND NOT (w.step = 0 AND f.kind = 'recv')
    AND NOT (f.src LIKE 'var:%' AND regexp_extract(f.src, '#([^#]*)$', 1) NOT IN ('request', 'req') AND (
      regexp_extract(f.src, '#([^#]*)$', 1) IN ('len', 'cap', 'int', 'int64', 'int32', 'uint64', 'float64', 'string', 'byte', 'rune', 'bool', 'str')
      OR EXISTS (SELECT 1 FROM pkgs k WHERE k.target = f.target AND k.repo = f.repo AND k.path = f.path AND k.name = regexp_extract(f.src, '#([^#]*)$', 1))
      OR EXISTS (SELECT 1 FROM functions fn WHERE fn.target = f.target AND fn.repo = f.repo AND fn.name = regexp_extract(f.src, '#([^#]*)$', 1))))
    AND NOT EXISTS (SELECT 1 FROM recurring.back r WHERE r.target = w.target AND r.id = f.src)
), found AS (
  SELECT b.target, b.way, s.kind FROM back b JOIN sources s ON s.target = b.target AND s.id = b.id
), hops AS (
  SELECT target, kind, i, len(way) - 1 AS last, way[i] AS a, way[i + 1] AS b
  FROM (SELECT *, unnest(range(1, len(way))) AS i FROM found)
), named AS (
  SELECT target, 'call:' || call_id AS id, callee_name || '@' || repo || ':' || path || ':' || line AS place FROM calls
)
SELECT DISTINCT
  CASE WHEN sa.id IS NOT NULL THEN 'source:' || sa.kind || '@' || h.a ELSE coalesce('call:' || na.place, h.a) END AS src_id,
  CASE WHEN sb.id IS NOT NULL THEN 'source:' || sb.kind || '@' || h.b ELSE coalesce(CASE WHEN h.i = h.last THEN 'sink:' ELSE 'call:' END || nb.place, h.b) END AS dst_id,
  'flows' AS rel, h.kind
FROM hops h
LEFT JOIN sources sa ON sa.target = h.target AND sa.id = h.a
LEFT JOIN sources sb ON sb.target = h.target AND sb.id = h.b
LEFT JOIN named na ON na.target = h.target AND na.id = h.a
LEFT JOIN named nb ON nb.target = h.target AND nb.id = h.b
LIMIT 400;`,
  },
  {
    label: 'calls around a name',
    sql: "SELECT src_id, src_kind, dst_id, dst_kind, rel, confidence, evidence\nFROM edges\nWHERE rel = 'calls'\n  AND (src_id LIKE 'fn:%ServeHTTP%' OR dst_id LIKE 'fn:%ServeHTTP%')\nLIMIT 200;",
  },
  {
    label: 'routes and handlers',
    sql: "SELECT repo, framework, method, pattern, handler, path, line,\n  coalesce(nullif(fn_id, ''), handler_fn) AS fn_id,\n  coalesce(method || ' ', '') || pattern || ' ' || coalesce(handler, '') AS label\nFROM routes\nORDER BY pattern\nLIMIT 300;",
  },
  {
    label: 'requests on the wire',
    sql: 'SELECT session, method, host, path, query, status, resp_content_type, resp_body_bytes, time_ms, entry_id\nFROM har_entries\nORDER BY started_at\nLIMIT 300;',
  },
  {
    label: 'a page and what it triggers',
    sql:
      "SELECT e.src_id, e.src_kind, e.dst_id, e.dst_kind, e.rel, e.confidence, e.evidence,\n  s.method || ' ' || s.path AS src_label, d.method || ' ' || d.path AS dst_label\nFROM edges e\nJOIN har_entries s ON s.target = e.target AND 'entry:' || s.entry_id = e.src_id\nJOIN har_entries d ON d.target = e.target AND 'entry:' || d.entry_id = e.dst_id\nWHERE e.rel = 'triggers'\n  AND regexp_matches(coalesce(d.resp_content_type, ''), 'json|html|xml|text/plain')\n  AND NOT regexp_matches(d.path, '^/_next/')\nLIMIT 400;",
  },
  {
    label: 'a value that travels',
    sql:
      "SELECT e.src_id, e.src_kind, e.dst_id, e.dst_kind, e.rel, e.confidence, e.evidence,\n  s.method || ' ' || s.path AS src_label,\n  coalesce(d.method || ' ' || d.path, CASE WHEN e.rel = 'yields' THEN e.evidence END) AS dst_label\nFROM edges e\nLEFT JOIN har_entries s ON s.target = e.target AND 'entry:' || s.entry_id = e.src_id\nLEFT JOIN har_entries d ON d.target = e.target AND 'entry:' || d.entry_id = e.dst_id\nWHERE e.rel IN ('yields', 'sent_in')\nLIMIT 400;",
  },
  {
    label: 'a value through time',
    sql:
      "-- Where a value goes, in the order it went: the response that first\n-- handed it out, then every request that sent it on or response that\n-- returned it again, each to the next.\n" +
      "WITH legs AS (\n  SELECT ye.target, ye.dst_id AS value, ye.src_id AS entry, 0 AS side, y.started_at AS seen_at, regexp_extract(ye.evidence, '^([^:]+):', 1) AS sat\n  FROM edges ye JOIN har_entries y ON y.target = ye.target AND 'entry:' || y.entry_id = ye.src_id\n  WHERE ye.rel = 'yields'\n  UNION ALL\n  SELECT se.target, se.src_id, se.dst_id, 1, c.started_at, se.evidence\n  FROM edges se JOIN har_entries c ON c.target = se.target AND 'entry:' || c.entry_id = se.dst_id\n  WHERE se.rel = 'sent_in'\n), ordered AS (\n  SELECT *, row_number() OVER (PARTITION BY target, value ORDER BY seen_at, side) AS hop,\n    count(*) OVER (PARTITION BY target, value) AS hops\n  FROM legs\n)\n" +
      "SELECT a.entry AS src_id, b.entry AS dst_id, CASE b.side WHEN 1 THEN 'sent' ELSE 'seen' END AS rel, a.value, b.sat,\n  strftime(CAST(a.seen_at AS TIMESTAMP), '%H:%M:%S') || ' ' || ha.method || ' ' || ha.host || ha.path AS src_label,\n  strftime(CAST(b.seen_at AS TIMESTAMP), '%H:%M:%S') || ' ' || hb.method || ' ' || hb.host || hb.path AS dst_label\nFROM ordered a\nJOIN ordered b ON b.target = a.target AND b.value = a.value AND b.hop = a.hop + 1\nJOIN har_entries ha ON ha.target = a.target AND 'entry:' || ha.entry_id = a.entry\nJOIN har_entries hb ON hb.target = b.target AND 'entry:' || hb.entry_id = b.entry\nWHERE a.hops >= 3 AND a.entry <> b.entry\nORDER BY a.value, a.hop\nLIMIT 300;",
  },
  {
    label: 'a parameter through time',
    sql:
      "-- Every request that sends a parameter, in the order they went, each\n-- to the next, with the value it carried.\n" +
      "WITH legs AS (\n  SELECT e.target, e.src_id AS entry, h.started_at AS seen_at,\n    regexp_extract(h.query, '(?:^|&)id=([^&]*)', 1) AS sent\n  FROM edges e JOIN har_entries h ON h.target = e.target AND 'entry:' || h.entry_id = e.src_id\n  WHERE e.rel = 'sends' AND e.dst_id = 'param:id'\n), ordered AS (\n  SELECT *, row_number() OVER (PARTITION BY target ORDER BY seen_at, entry) AS hop FROM legs\n)\n" +
      "SELECT a.entry AS src_id, b.entry AS dst_id, CASE WHEN a.sent = b.sent THEN 'same' ELSE 'changed' END AS rel, a.sent, b.sent AS next_sent,\n  strftime(CAST(a.seen_at AS TIMESTAMP), '%H:%M:%S') || ' ' || ha.method || ' ' || ha.host || ha.path AS src_label,\n  strftime(CAST(b.seen_at AS TIMESTAMP), '%H:%M:%S') || ' ' || hb.method || ' ' || hb.host || hb.path AS dst_label\nFROM ordered a\nJOIN ordered b ON b.target = a.target AND b.hop = a.hop + 1\nJOIN har_entries ha ON ha.target = a.target AND 'entry:' || ha.entry_id = a.entry\nJOIN har_entries hb ON hb.target = b.target AND 'entry:' || hb.entry_id = b.entry\nORDER BY a.hop\nLIMIT 300;",
  },
  {
    label: 'parameters endpoints share',
    sql:
      "SELECT e.src_id, e.src_kind, e.dst_id, e.dst_kind, e.rel, e.confidence, e.evidence,\n  strftime(CAST(s.started_at AS TIMESTAMP), '%H:%M:%S') || ' ' || s.method || ' ' || s.path AS src_label\nFROM edges e\nJOIN har_entries s ON s.target = e.target AND 'entry:' || s.entry_id = e.src_id\nWHERE e.rel = 'sends'\n  AND e.dst_id IN (SELECT dst_id FROM edges WHERE rel = 'sends' GROUP BY dst_id HAVING count(DISTINCT src_id) > 1)\nLIMIT 400;",
  },
  {
    label: 'parameters on the wire',
    sql: "SELECT host, path, split_part(kv, '=', 1) AS param, count(*) AS n\nFROM (SELECT host, path, unnest(string_split(query, '&')) AS kv FROM har_entries WHERE query <> '')\nGROUP BY ALL\nORDER BY n DESC, host, path\nLIMIT 300;",
  },
  {
    label: 'hosts the code names',
    sql: "SELECT value, kind, count(*) AS places, count(DISTINCT repo) AS repos\nFROM literals\nWHERE kind IN ('url', 'host')\nGROUP BY value, kind\nORDER BY places DESC, value\nLIMIT 300;",
  },
]

// defaultSql is what the box opens on.
export const defaultSql = STARTERS[0]!.sql
