// The Studio's pages, by path. /drop is M1 1.1; /review and /order arrive
// with 1.7 and 1.2 and say so until then.
import { Drop } from "./drop/Drop.tsx";

function Later({ title, line }: { title: string; line: string }) {
  return (
    <main className="page">
      <h1 className="display">{title}</h1>
      <p className="card">{line}</p>
      <a className="btn btn-ghost" href="/drop">
        Go to the drop page
      </a>
    </main>
  );
}

export function App() {
  const path = location.pathname;
  if (path === "/drop" || path.startsWith("/drop/")) return <Drop />;
  if (path.startsWith("/review")) return <Later title="The review room" line="The review room opens here soon. For now your cards come in Telegram." />;
  if (path.startsWith("/order")) return <Later title="The order sheet" line="The order sheet opens here soon. For now the plan comes in Telegram." />;
  return <Later title="Divine Union Studio" line="Nothing here." />;
}
