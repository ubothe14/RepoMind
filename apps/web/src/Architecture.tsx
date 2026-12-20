import { useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Controls,
  Background,
  MarkerType,
  Position,
  useNodesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import dagre from "@dagrejs/dagre";
import mermaidUrl from "mermaid/dist/mermaid.min.js?url";
import { Download, ExternalLink, GitBranch } from "lucide-react";
import { Button } from "./components/ui/button";
import {
  dependencyGraph,
  routeGraph,
  mermaidSource,
  type Diagram,
} from "./graph";
import type { Analysis } from "../../api/src/analysis";

type Mermaid = typeof import("mermaid").default;
let loaded: Promise<Mermaid> | undefined;
function loadMermaid() {
  return (loaded ??= new Promise<Mermaid>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = mermaidUrl;
    script.onload = () => {
      const api = (window as unknown as { mermaid: Mermaid }).mermaid;
      api.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "dark",
        htmlLabels: false,
        flowchart: { htmlLabels: false, useMaxWidth: false },
      });
      resolve(api);
    };
    script.onerror = () => {
      loaded = undefined;
      reject(Error());
    };
    document.head.append(script);
  }));
}
function Preview({ code }: { code: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let alive = true;
    loadMermaid()
      .then((m) =>
        m.render("diagram" + crypto.randomUUID().replaceAll("-", ""), code),
      )
      .then(({ svg }) => {
        if (alive)
          setUrl("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
      })
      .catch(() => {
        if (alive) setUrl("error");
      });
    return () => {
      alive = false;
    };
  }, [code]);
  return (
    <div className="rounded-lg bg-[#10101b] p-3">
      {url && url !== "error" ? (
        <div className="overflow-auto max-h-[480px]">
          <img
            className="max-w-none"
            src={url}
            alt="Mermaid architecture diagram"
          />
        </div>
      ) : (
        <p role="status">
          {url
            ? "Preview failed. The diagram source is below."
            : "Rendering diagram…"}
        </p>
      )}
      <details>
        <summary>Mermaid source</summary>
        <pre className="overflow-auto max-h-52 text-xs">{code}</pre>
      </details>
    </div>
  );
}
function Canvas({
  graph,
  inferred,
  selected,
  onPick,
}: {
  graph: Diagram;
  inferred: boolean;
  selected: string;
  onPick: (id: string) => void;
}) {
  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph()
      .setGraph({ rankdir: "LR", ranksep: 75, nodesep: 24 })
      .setDefaultEdgeLabel(() => ({}));
    graph.vertices.forEach((v) => g.setNode(v.id, { width: 196, height: 66 }));
    graph.links.forEach((l) => g.setEdge(l.from, l.to));
    dagre.layout(g);
    return graph.vertices.map((v) => {
      const pos = g.node(v.id);
      const file = v.kind === "file";
      const title = file ? v.label.split("/").pop() : v.label;
      const detail = file
        ? v.label.slice(0, -(title?.length || 0)) || "Root file"
        : v.kind;
      const color = file
        ? "#ad96ff"
        : v.kind === "unresolved"
          ? "#f9b962"
          : "#54daca";
      return {
        id: v.id,
        position: { x: pos.x - 98, y: pos.y - 33 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        ariaLabel: v.label,
        style: {
          width: 196,
          height: 66,
          background: "#1d1d31",
          borderColor: color,
          borderRadius: 10,
          color: "#fff",
          textAlign: "left" as const,
        },
        data: {
          label: (
            <div title={v.label}>
              <div className="truncate text-xs" style={{ color }}>
                {detail}
              </div>
              <div className="truncate text-sm font-semibold">{title}</div>
            </div>
          ),
        },
      };
    });
  }, [graph]);
  const [nodes, setNodes, onNodesChange] = useNodesState(layout);
  useEffect(() => setNodes(layout), [layout, setNodes]);
  const edges = graph.links.map((l, i) => {
    const active = !selected || [l.from, l.to].includes(selected);
    const color = active ? "#b5a1ff" : "#45435b";
    return {
      id: "edge" + i,
      source: l.from,
      target: l.to,
      markerEnd: { type: MarkerType.ArrowClosed, color },
      style: {
        stroke: color,
        strokeWidth: active ? 2 : 1,
        strokeDasharray: inferred ? "6 4" : undefined,
      },
    };
  });
  return (
    <div className="h-[430px] rounded-xl overflow-hidden border border-white/10">
      <ReactFlow
        colorMode="dark"
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1.1 }}
        minZoom={0.06}
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        nodesConnectable={false}
        deleteKeyCode={null}
        onNodeClick={(_, node) => onPick(node.id)}
        onPaneClick={() => onPick("")}
        onNodeDragStop={(_, node) => onPick(node.id)}
      >
        <Background gap={19} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
const field =
  "min-w-0 max-w-full rounded-lg border border-white/15 bg-[#11111c] px-3 py-2 text-sm";
export default function Architecture({
  data,
  repo,
}: {
  data: Analysis;
  repo: { fullName: string; commitSha: string };
}) {
  const [flow, setFlow] = useState(false);
  const [external, include] = useState(false);
  const [focus, setFocus] = useState("");
  const [routeIndex, choose] = useState(0);
  const [selected, pick] = useState("");
  const [preview, toggle] = useState(false);
  const routes = data.routes || [];
  const route = routes[routeIndex];
  const graph = useMemo(
    () =>
      flow && route
        ? routeGraph(route)
        : dependencyGraph(data, focus, external),
    [flow, route, data, focus, external],
  );
  const code = mermaidSource(graph, flow);
  const byId = new Map(graph.vertices.map((n) => [n.id, n]));
  const current = byId.get(selected);
  const links = graph.links.filter(
    (l) => !selected || l.from === selected || l.to === selected,
  );
  function source(site: NonNullable<typeof current>["site"]) {
    if (!site) return null;
    return (
      <a
        className="inline-flex items-center gap-1 text-violet-300 hover:underline break-all"
        href={
          "https://github.com/" +
          repo.fullName +
          "/blob/" +
          repo.commitSha +
          "/" +
          site.path.split("/").map(encodeURIComponent).join("/") +
          "#L" +
          site.startLine +
          "-L" +
          site.endLine
        }
        target="_blank"
        rel="noreferrer"
      >
        {site.path}:{site.startLine}–{site.endLine}
        <ExternalLink size={13} />
      </a>
    );
  }
  return (
    <div className="my-5 rounded-xl border border-violet-400/25 bg-[#11111b] p-3 sm:p-5">
      <div className="flex items-center gap-2 flex-wrap mb-3">
        <h3 className="text-base font-semibold mr-auto flex gap-2 items-center">
          <GitBranch size={18} />
          Architecture
        </h3>
        <Button
          variant={flow ? "outline" : "default"}
          aria-pressed={!flow}
          onClick={() => {
            setFlow(false);
            pick("");
          }}
        >
          Dependency graph
        </Button>
        <Button
          variant={flow ? "default" : "outline"}
          aria-pressed={flow}
          onClick={() => {
            setFlow(true);
            pick("");
          }}
        >
          Request flows ({routes.length})
        </Button>
      </div>
      {flow && !route ? (
        <p className="text-sm text-zinc-400">
          No supported HTTP routes found. Look for literal routes on app, api,
          router, server or routes.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            {flow ? (
              <select
                aria-label="HTTP route"
                className={field + " flex-1"}
                value={routeIndex}
                onChange={(e) => {
                  choose(Number(e.target.value));
                  pick("");
                }}
              >
                {routes.map((r, i) => (
                  <option key={i} value={i}>
                    {r.method} {r.pattern} · {r.path}:{r.startLine}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <select
                  aria-label="Focus file"
                  className={field + " flex-1"}
                  value={focus}
                  onChange={(e) => {
                    setFocus(e.target.value);
                    pick("");
                  }}
                >
                  <option value="">All connected files</option>
                  {data.statuses.map((s) => (
                    <option key={s.path}>{s.path}</option>
                  ))}
                </select>
                <label className="flex gap-2 text-sm items-center">
                  <input
                    type="checkbox"
                    checked={external}
                    onChange={(e) => {
                      include(e.target.checked);
                      pick("");
                    }}
                  />
                  External and unresolved
                </label>
              </>
            )}
          </div>
          <p className="text-sm my-3 text-zinc-400">
            {flow
              ? "Inferred from source. Dashed arrows show possible calls, not an observed execution trace. Route prefixes may be mounted elsewhere."
              : "Arrows point from an importer to its dependency. Select a node to inspect its connections."}
          </p>
          {flow && <div className="text-sm mb-2">{source(route)}</div>}
          {graph.limited && (
            <p className="text-amber-300 text-sm mb-3">
              {flow
                ? "Showing up to 32 steps."
                : "Limited to 40 nodes and 80 connections. Focus a file to narrow the view."}
            </p>
          )}
          {!graph.vertices.length ? (
            <p className="text-sm">
              No internal imports found. Include external dependencies or choose
              a file.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 mb-3 text-sm">
                <span className="mr-auto text-zinc-400">
                  {graph.vertices.length} nodes · {graph.links.length}{" "}
                  connections
                </span>
                <Button variant="outline" onClick={() => toggle(!preview)}>
                  {preview ? "Interactive view" : "Mermaid preview"}
                </Button>
                <Button asChild variant="outline">
                  <a
                    download={flow ? "request-flow.mmd" : "dependencies.mmd"}
                    href={
                      "data:text/plain;charset=utf-8," +
                      encodeURIComponent(code)
                    }
                  >
                    <Download size={14} />
                    Export .mmd
                  </a>
                </Button>
              </div>
              {preview ? (
                <Preview key={code} code={code} />
              ) : (
                <Canvas
                  key={JSON.stringify([flow, focus, external, routeIndex])}
                  graph={graph}
                  inferred={flow}
                  selected={selected}
                  onPick={pick}
                />
              )}
              <div className="mt-3 flex flex-wrap gap-2 items-center">
                <select
                  className={field + " flex-1"}
                  value={selected}
                  onChange={(e) => pick(e.target.value)}
                  aria-label="Inspect node"
                >
                  <option value="">All connections</option>
                  {graph.vertices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
                {current?.kind === "file" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setFocus(current.label);
                      pick("");
                    }}
                  >
                    Focus file
                  </Button>
                )}
              </div>
              <div className="max-h-56 overflow-auto text-sm mt-2">
                {!links.length && <p>No connections in this view.</p>}
                {links.map((l, i) => (
                  <div
                    key={i}
                    className="flex flex-wrap justify-between gap-2 py-2 border-b border-white/5 break-all"
                  >
                    <span>
                      {byId.get(l.from)?.label} → {byId.get(l.to)?.label}
                    </span>
                    {source(l.site)}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
