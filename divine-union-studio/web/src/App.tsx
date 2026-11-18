// The Studio's pages, by path. /drop is M1 1.1, /review is 1.7; /order arrives
// with 1.2 and says so until then.
import { Drop } from "./drop/Drop.tsx";
import { Review } from "./review/Review.tsx";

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
  if (path === "/review" || path.startsWith("/review/")) return <Review path={path} />;
  if (path.startsWith("/order")) return <Later title="The order sheet" line="The order sheet opens here soon. For now the plan comes in Telegram." />;
  return <Later title="Divine Union Studio" line="Nothing here." />;
}
