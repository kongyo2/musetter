import Link from "next/link";

type Section = {
  title: string;
  body?: string;
  items?: string[];
  parts?: { title: string; body: string }[];
};

export const Doc = ({
  title,
  line = "border-border",
  sections,
}: {
  title: string;
  line?: string;
  sections: Section[];
}) => (
  <div className="min-h-screen bg-black text-white p-8">
    <div className="max-w-4xl mx-auto">
      <h1 className="text-4xl font-bold mb-8">{title}</h1>
      <div className="space-y-6 text-gray-300">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-2xl font-bold text-white mb-4">{s.title}</h2>
            {s.body && <p className={s.items && "mb-2"}>{s.body}</p>}
            {s.items && (
              <ul className="list-disc list-inside space-y-2 ml-4">
                {s.items.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
            {s.parts && (
              <div className="space-y-4">
                {s.parts.map((p) => (
                  <div key={p.title}>
                    <h3 className="text-xl font-bold text-white mb-2">{p.title}</h3>
                    <p>{p.body}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
        <div className={"mt-12 pt-8 border-t " + line}>
          <Link href="/" className="text-blue-400 hover:underline">
            ← トップページに戻る
          </Link>
        </div>
      </div>
    </div>
  </div>
);
