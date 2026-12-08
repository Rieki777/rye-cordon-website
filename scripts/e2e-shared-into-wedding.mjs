/*
 * R-13, Rye's words: "Yes, add a "use it in my wedding" button". A design shared
 * to the library goes into a wedding from the library, on a desktop and on a
 * phone, through the wedding's own empty design (the same path as a pasted
 * library address). A wedding that already has things is left as it is; a
 * browser with no wedding is told so; a couple already together never reads
 * the word wedding on the button.
 *
 * It makes five designs (one shared land design, three weddings and a couple
 * already together), the most one address may make in an hour, so it runs on
 * its own fresh server: the two big scripts already use their five.
 *
 *   node scripts/e2e-shared-into-wedding.mjs http://localhost:3415
 */

import { pathToFileURL } from "node:url";
import { FRESH, BASE, DESK, PHONE, beginReady, check, createWedding, finish, keepLink, must, person, press, ready, refuseLiveWrites, until, viewOf } from "./e2e-kit.mjs";

const TITLE = "Orchard to share";
const deviceList = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("wr-designs") || "[]"));

/** A land design laid out from the books and shared to the library through its own session. */
async function sharedLand() {
  const { ctx, page } = await person(DESK, "shared-land");
  await page.goto(`${BASE}/w/new?way=land`);
  await page.getByLabel(/call this land/i).fill("An orchard field");
  await beginReady(page, /^Begin your design/);
  await press(page, page.getByRole("button", { name: /^Begin your design/ }));
  await page.waitForURL(/\/w\/[^/]+\/(design|place)/, { timeout: 30000 });
  await ready(page);
  await keepLink(page, 15000);
  const sid = page.url().match(/\/w\/([^/#?]+)/)[1];
  // the books' layout for this land, through the same step the design page sends
  if (!(await viewOf(ctx, sid)).plan.items.length) {
    await page.goto(`${BASE}/w/${sid}/design`);
    await ready(page);
    await press(page, page.getByRole("button", { name: "Or start from the layout in the books", exact: true }));
    await until(async () => (await viewOf(ctx, sid)).plan.items.length > 5, 15000, "the books' layout on the land design");
  }
  const r = await ctx.request.post(`${BASE}/api/w/share`, { headers: { ...FRESH, "X-Wedding": sid }, data: { title: TITLE, picture: false } });
  must(r.ok(), `sharing the land design answered ${r.status()}`);
  const shared = (await viewOf(ctx, sid)).plan.shared;
  must(shared?.id, "the land design holds no shared copy");
  const pub = await (await ctx.request.get(`${BASE}/api/space/designs/${shared.id}`, { headers: FRESH })).json();
  return { id: shared.id, items: pub.items.length };
}

/** From the library: the card's link, the design's own page, the button, and the wedding's empty design. */
async function takeFromLibrary(page, ctx, sid, pub, where) {
  await page.goto(`${BASE}/space/library`);
  const link = page.getByRole("link", { name: `Use it in my wedding: ${TITLE}`, exact: true });
  await link.waitFor({ timeout: 15000 });
  await press(page, link);
  await page.waitForURL(new RegExp(`/space/d/${pub.id}#use-in-wedding$`));
  const part = page.locator("[data-take-into-wedding]");
  await part.waitFor();
  const mine = (await deviceList(page)).find((d) => d.sid === sid);
  must(mine, `${where}: this browser does not remember its wedding`);
  must((await part.locator("[data-take-one]").innerText()).includes(mine.title), `${where}: the page does not name the wedding this browser holds`);
  await press(page, part.getByRole("button", { name: "Use it in my wedding", exact: true }));
  await page.waitForURL(new RegExp(`/w/${sid}/design`), { timeout: 20000 });
  await ready(page);
  const from = page.locator("[data-wedding-from-shared]");
  await from.locator("[data-came-with]").waitFor({ timeout: 15000 });
  must(await from.evaluate((d) => d.open), `${where}: the shared design part is not open`);
  await from.getByText(`${TITLE}, a design shared by`).waitFor({ timeout: 15000 });
  must(!new URL(page.url()).search.includes("from="), `${where}: the address still carries the shared design, so a reload would offer it again`);
  // the same path as a pasted address: Begin from it, then the design opens with the shared design's things
  await press(page, from.getByRole("button", { name: "Begin from it", exact: true }));
  await page.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 20000 });
  const plan = (await viewOf(ctx, sid)).plan;
  must(plan.items.length === pub.items, `${where}: the wedding holds ${plan.items.length} things, the shared design ${pub.items}`);
  must(plan.items.every((i) => i.gift.open === false), `${where}: a copied thing began open to guests`);
  must(!plan.shared, `${where}: taking a shared design made the wedding public`);
  must(!plan.kind, `${where}: the wedding became a land design`);
}

export async function sharedIntoWedding() {
  refuseLiveWrites();
  let pub = null;
  await check("R-13: a land design laid out from the books is shared to the library", null, async () => {
    pub = await sharedLand();
  });
  if (!pub) return;

  const A = await person(DESK, "r13-wedding-desk");
  let made = null;
  await check("R-13 desktop: from the library card, Use it in my wedding takes the shared design into the wedding's empty design, through Begin from it", A.page, async () => {
    made = await createWedding(A.page, { a: "God", b: "Goddess", nameA: "Asha", nameB: "Ben" });
    await takeFromLibrary(A.page, A.ctx, made.sid, pub, "desktop");
  });
  if (made) {
    await check("R-13 desktop: a wedding that already has things is left as it is, and says how many", A.page, async () => {
      const before = (await viewOf(A.ctx, made.sid)).plan.items.length;
      await A.page.goto(`${BASE}/space/d/${pub.id}#use-in-wedding`);
      const part = A.page.locator("[data-take-into-wedding]");
      await press(A.page, part.getByRole("button", { name: "Use it in my wedding", exact: true }));
      const said = part.locator("[data-take-has-things]");
      await said.waitFor({ timeout: 15000 });
      must(new RegExp(`already has ${before} things on its land`).test(await said.innerText()), `the page says: ${await said.innerText()}`);
      must(/\/space\/d\//.test(A.page.url()), "the page went on to the wedding anyway");
      must((await viewOf(A.ctx, made.sid)).plan.items.length === before, "the wedding's things changed");
    });
  }

  const P = await person(PHONE, "r13-wedding-phone");
  await check("R-13 phone: the same from the library on a phone", P.page, async () => {
    const m = await createWedding(P.page, { a: "Goddess", b: "God", nameA: "Noor", nameB: "Maya" });
    await takeFromLibrary(P.page, P.ctx, m.sid, pub, "phone");
  });

  const T = await person(DESK, "r13-together");
  await check("R-13: a couple already together reads Use it in my Space of Love, and no wedding on it", T.page, async () => {
    await createWedding(T.page, { a: "God", b: "Goddess", nameA: "Rumi", nameB: "Lale", way: "together" });
    await T.page.goto(`${BASE}/space/library`);
    await T.page.getByRole("link", { name: `Use it in my Space of Love: ${TITLE}`, exact: true }).waitFor({ timeout: 15000 });
    await T.page.goto(`${BASE}/space/d/${pub.id}`);
    const part = T.page.locator("[data-take-into-wedding]");
    await part.getByRole("button", { name: "Use it in my Space of Love", exact: true }).waitFor();
    must(!/wedding/i.test(await part.innerText()), `the part says wedding to a couple already together: ${await part.innerText()}`);
  });

  await check("R-13: a design that chose Start with bare land and has nothing on it is told what happens, and its starting page comes back with the shared design", T.page, async () => {
    const sid = (await deviceList(T.page)).find((d) => d.kind === "together")?.sid;
    must(sid, "this browser does not remember the Space of Love");
    await T.page.goto(`${BASE}/w/${sid}/design`);
    await ready(T.page);
    await press(T.page, T.page.getByRole("button", { name: "Start with bare land", exact: true }));
    await T.page.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 15000 });
    must((await viewOf(T.ctx, sid)).plan.items.length === 0, "bare land is not empty");
    await T.page.goto(`${BASE}/space/d/${pub.id}`);
    const part = T.page.locator("[data-take-into-wedding]");
    await press(T.page, part.getByRole("button", { name: "Use it in my Space of Love", exact: true }));
    const said = part.locator("[data-take-bare]");
    await said.waitFor({ timeout: 15000 });
    must(/began as bare land and has nothing on it yet\. Its starting page comes back/.test(await said.innerText()), `the page says: ${await said.innerText()}`);
    must((await part.locator("[role=status] button").count()) === 0, "a button sits inside the live region");
    await press(T.page, part.getByRole("button", { name: /^Go to / }));
    await T.page.waitForURL(new RegExp(`/w/${sid}/design`), { timeout: 20000 });
    await ready(T.page);
    const from = T.page.locator("[data-wedding-from-shared]");
    await from.locator("[data-came-with]").waitFor({ timeout: 15000 });
    await from.getByText(`${TITLE}, a design shared by`).waitFor({ timeout: 15000 });
    await press(T.page, from.getByRole("button", { name: "Begin from it", exact: true }));
    await T.page.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 20000 });
    const plan = (await viewOf(T.ctx, sid)).plan;
    must(plan.items.length === pub.items, `the Space of Love holds ${plan.items.length} things, the shared design ${pub.items}`);
  });

  const N = await person(DESK, "r13-none");
  await check("R-13: a browser with no wedding gets no library link, and the button says so and offers to begin one", N.page, async () => {
    await N.page.goto(`${BASE}/space/library`);
    await N.page.getByRole("link", { name: new RegExp(TITLE) }).first().waitFor({ timeout: 15000 });
    must((await N.page.locator("[data-take-link]").count()) === 0, "the library offers Use it in my wedding to a browser with no wedding");
    await N.page.goto(`${BASE}/space/d/${pub.id}`);
    const part = N.page.locator("[data-take-into-wedding]");
    await press(N.page, part.getByRole("button", { name: "Use it in my wedding", exact: true }));
    await part.getByText("I do not see a wedding of yours in this browser.").waitFor();
    must((await part.getByRole("button", { name: "Begin a new one from it", exact: true }).count()) === 1, "no way to begin a wedding from it");
  });

  await check("R-13: Begin a new one from it, followed through: the new wedding's empty design offers the shared design and takes it", N.page, async () => {
    await press(N.page, N.page.locator("[data-take-into-wedding]").getByRole("button", { name: "Begin a new one from it", exact: true }));
    await N.page.waitForURL(/\/w\/new/, { timeout: 15000 });
    // the fifth design this script makes: the most one address may make in an hour
    const m = await createWedding(N.page, { a: "Goddess", b: "Goddess", nameA: "Ila", nameB: "Sana" });
    await N.page.goto(`${BASE}/w/${m.sid}/design`);
    await ready(N.page);
    const from = N.page.locator("[data-wedding-from-shared]");
    await from.locator("[data-came-with]").waitFor({ timeout: 15000 });
    await from.getByText(`${TITLE}, a design shared by`).waitFor({ timeout: 15000 });
    await press(N.page, from.getByRole("button", { name: "Begin from it", exact: true }));
    await N.page.getByRole("group", { name: "See the design as" }).waitFor({ timeout: 20000 });
    const plan = (await viewOf(N.ctx, m.sid)).plan;
    must(plan.items.length === pub.items, `the new wedding holds ${plan.items.length} things, the shared design ${pub.items}`);
    must(!(await N.page.evaluate(() => sessionStorage.getItem("wr-take-from"))), "the waiting design stays in the tab after it was taken");
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    await sharedIntoWedding();
  } finally {
    await finish("Shared into a wedding e2e");
  }
}
