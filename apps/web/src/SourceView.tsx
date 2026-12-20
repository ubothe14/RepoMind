import { useEffect, useRef } from "react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import Worker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";

Object.assign(self, { MonacoEnvironment: { getWorker: () => new Worker() } });
export default function SourceView({
  text,
  path,
  startLine,
  endLine,
}: {
  text: string;
  path: string;
  startLine: number;
  endLine: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const editor = monaco.editor.create(ref.current!, {
      value: text,
      language: /\.tsx?$/i.test(path)
        ? "typescript"
        : /\.jsx?$/i.test(path)
          ? "javascript"
          : "plaintext",
      readOnly: true,
      domReadOnly: true,
      links: false,
      automaticLayout: true,
      theme: "vs-dark",
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      ariaLabel: path + " lines " + startLine + " to " + endLine,
    });
    const range = new monaco.Range(
      startLine,
      1,
      endLine,
      editor.getModel()!.getLineMaxColumn(endLine),
    );
    editor.createDecorationsCollection([
      { range, options: { isWholeLine: true, className: "citation-range" } },
    ]);
    editor.revealRangeInCenter(range);
    return () => editor.dispose();
  }, [text, path, startLine, endLine]);
  return <div ref={ref} className="h-80 w-full" />;
}
