import {
  GitBranch,
  Boxes,
  Terminal,
  CodeXml,
  MessagesSquare,
  Workflow,
  FilePenLine,
  ArrowUpRight,
} from "lucide-react";
export function Hero() {
  return (
    <div className="intro">
      <div className="eyebrow">
        <span className="pulse" />
        LOCAL CODE INTELLIGENCE
      </div>
      <h1>
        Understand your
        <br />
        <em>codebase.</em>
      </h1>
      <p>
        Explore dependencies, ask questions with source citations and draft
        documentation from a public GitHub repository.
      </p>
      <div className="network" aria-hidden="true">
        <svg viewBox="0 0 520 360" fill="none">
          <defs>
            <pattern
              id="dots"
              width="18"
              height="18"
              patternUnits="userSpaceOnUse"
            >
              <circle cx="1" cy="1" r="1" fill="#b49aff" opacity=".31" />
            </pattern>
            <linearGradient id="tile" x2="1" y2="1">
              <stop stopColor="#d4c4ff" />
              <stop offset=".36" stopColor="#9762ff" />
              <stop offset="1" stopColor="#4016be" />
            </linearGradient>
            <linearGradient id="rim">
              <stop stopColor="#3a1b89" />
              <stop offset=".5" stopColor="#a472ff" />
              <stop offset="1" stopColor="#341979" />
            </linearGradient>
          </defs>
          <rect width="520" height="360" fill="url(#dots)" />
          {[0, 1, 2, 3].map((i) => (
            <g
              key={i}
              transform={
                "translate(" +
                (i % 2 ? 520 : 0) +
                " " +
                (i > 1 ? 360 : 0) +
                ") scale(" +
                (i % 2 ? -1 : 1) +
                " " +
                (i > 1 ? -1 : 1) +
                ")"
              }
            >
              <path
                d="M260 180H150Q130 180 130 160V92Q130 76 114 76H60M260 192H76M260 142H176Q161 142 161 127V38"
                stroke="#7f60d9"
                strokeWidth="1.3"
              />
              <path
                d="M130 146V92Q130 76 114 76H70"
                stroke="#ddcaff"
                strokeWidth="1.6"
              />
              <circle cx="130" cy="146" r="3" fill="#dfcaff" />
              <circle cx="161" cy="38" r="3" fill="#a78bfa" />
              <circle cx="76" cy="192" r="3" fill="#a78bfa" />
            </g>
          ))}
          {[60, 30, 0].map((dy, i) => (
            <g key={dy} transform={"translate(0 " + dy + ")"}>
              <path
                d="M149 145v13q0 6 9 11l91 48q11 6 22 0l91-48q9-5 9-11v-13Z"
                stroke="#bc99ff"
                fill="url(#rim)"
              />
              <path
                d="M158 135 249 87Q260 81 271 87L362 135Q380 145 362 155L271 203Q260 209 249 203L158 155Q140 145 158 135Z"
                stroke="#eadfff"
                strokeWidth="1.6"
                fill={i === 2 ? "url(#tile)" : "#321b70"}
              />
            </g>
          ))}
          <path
            d="m237 130-31 15 31 15m46-30 31 15-31 15m-11-39-24 48"
            stroke="white"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="7"
          />
        </svg>
        {[GitBranch, Boxes, Terminal, CodeXml].map((Icon, i) => (
          <span className={"sat sat" + i} key={i}>
            <Icon size={22} />
          </span>
        ))}
      </div>
    </div>
  );
}
export function Features() {
  return (
    <div className="features">
      {[
        {
          Icon: MessagesSquare,
          title: "Ask the codebase",
          body: "Trace answers back to exact lines in your repository.",
        },
        {
          Icon: Workflow,
          title: "Map dependencies",
          body: "Follow imports and request paths in interactive diagrams.",
        },
        {
          Icon: FilePenLine,
          title: "Write & review",
          body: "Draft guides, review files and summarize pull requests.",
        },
      ].map(({ Icon, title, body }) => (
        <a href="#guide" key={title}>
          <Icon size={23} />
          <h2>
            {title} <ArrowUpRight size={16} />
          </h2>
          <p>{body}</p>
        </a>
      ))}
    </div>
  );
}
