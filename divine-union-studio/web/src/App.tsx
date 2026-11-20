// The Studio's pages, by path: /drop (M1 1.1), /review (1.7), /order/14 (the
// order sheet, G0 on the web). Every page says to open it in Safari when it
// is inside Telegram's in-app browser (QA M5).
import type { ReactNode } from "react";
import { Drop } from "./drop/Drop.tsx";
import { OrderSheet } from "./order/OrderSheet.tsx";
import { Review } from "./review/Review.tsx";
import { InAppBanner } from "./ui/InApp.tsx";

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

function pageFor(path: string): ReactNode {
  if (path === "/drop" || path.startsWith("/drop/")) return <Drop />;
  if (path === "/review" || path.startsWith("/review/")) return <Review path={path} />;
  const order = /^\/order\/(\d+)\/?$/.exec(path);
  if (order) return <OrderSheet seq={order[1]!} />;
  if (path.startsWith("/order")) return <Later title="The order sheet" line="Open an order's sheet from its plan card in Telegram, or send /order 14." />;
  return <Later title="Studio" line="Nothing here." />;
}

export function App() {
  return (
    <>
      <InAppBanner />
      {pageFor(location.pathname)}
    </>
  );
}
