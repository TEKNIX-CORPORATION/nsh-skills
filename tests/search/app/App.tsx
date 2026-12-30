import { List, mount, Scroll, Text, UrlScheme, View } from "nsh";
import { Button, createNavStack, Input, Link, NavPage, NavStack } from "nsh/base";
import { Head } from "nsh/web";

/** An app whose mistakes are known. Each address is there for something. */
type Note = { slug: string; title: string; summary: string; body: string[] };
const NOTES: Note[] = [
  { slug: "tomatoes", title: "When to plant tomatoes", summary: "Plant tomatoes two weeks after the last frost.", body: ["Plant tomatoes outside two weeks after the last frost, when the nights are mild.", "The soil has to be at 16 °C or more, day and night, for some days in a row."] },
  { slug: "roses", title: "Pruning </script><b>roses</b> & more", summary: 'Prune roses in late "winter".', body: ["Prune in late winter, before the buds open, and take away what has died.", "Cut <above> an outward bud & keep the centre open, so that air gets in."] },
];
const ROWS = Array.from({ length: 300 }, (_, at) => `Plant number ${at + 1}`);
type Route = { name: "home" | "plants" | "about" | "account" | "lost"; path: string } | { name: "note"; path: string; note: Note };

const HOME: Route = { name: "home", path: "/" };
function at(path: string): Route[] {
  const note = NOTES.find(({ slug }) => path === `/notes/${slug}`);
  if (path === "/" || path === "") return [HOME];
  if (note) return [HOME, { name: "note", path, note }];
  const name = ({ "/plants": "plants", "/about": "about", "/account": "account" } as const)[path] ?? "lost";
  return [HOME, { name, path }];
}
const address = UrlScheme.url();
const nav = createNavStack<Route>(at(address ? new URL(address, "https://garden.example").pathname : "/"));

function To(props: { href: string; children: string }) {
  return (
    <Link href={props.href} openWith="app" onOpen={() => nav.push(at(props.href)[1] ?? HOME)}>
      <Text class="text-foreground">{props.children}</Text>
    </Link>
  );
}

function Page(props: { title: string; about?: string; path: string; hidden?: boolean; jsonLd?: object; children: unknown }) {
  return (
    <NavPage title={props.title} class="bg-background">
      <Head title={`${props.title} · Garden Notes`} description={props.about} canonical={props.path} lang="en" jsonLd={props.jsonLd} meta={props.hidden ? [{ name: "robots", content: "noindex" }] : []} />
      <Scroll class="flex-1">
        <View web={{ element: "article" }} class="p-6 gap-4">
          <Text role="header" accessibilityLevel={1} class="text-3xl text-foreground">{props.title}</Text>
          {props.children}
        </View>
      </Scroll>
    </NavPage>
  );
}
const Words = (props: { children: string }) => <Text web={{ element: "p" }} class="text-foreground">{props.children}</Text>;

function Shown(props: { route: Route }) {
  const { route } = props;
  if (route.name === "note") {
    return (
      <Page title={route.note.title} about={route.note.summary} path={route.path} jsonLd={{ "@context": "https://schema.org", "@type": "Article", headline: route.note.title }}>
        {route.note.body.map((words) => <Words>{words}</Words>)}
        <Text class="hidden text-foreground">never shown</Text>
        <Input placeholder="Your address" value="typed by somebody" />
        <To href="/">All notes</To>
      </Page>
    );
  }
  if (route.name === "plants") {
    return (
      <NavPage title="Plants" class="bg-background">
        <Head title="All plants · Garden Notes" description="Every plant in the garden, by its number." canonical="/plants" />
        <Text role="header" accessibilityLevel={1} class="text-3xl text-foreground">All plants</Text>
        <List each={ROWS} class="flex-1">{(row) => <Text class="py-2 text-foreground">{row()}</Text>}</List>
      </NavPage>
    );
  }
  if (route.name === "about") return <Page title="About the garden" path="/about"><Words>Short.</Words></Page>;
  if (route.name === "account") return <Page title="Your account" path="/account" hidden><Words>For you only.</Words></Page>;
  if (route.name === "lost") return <Page title="Nothing here" path={route.path} hidden><Words>There is no such page.</Words></Page>;
  return (
    <Page title="Notes on a garden" about="Short notes about growing vegetables and flowers." path="/">
      <Words>What to plant, when to do it, and how to look after it through the year, from people who have tried it.</Words>
      {NOTES.map(({ slug, title }) => <To href={`/notes/${slug}`}>{title}</To>)}
      <To href="/plants">All plants</To>
      <To href="/account">Your account</To>
      <To href="/gone">A page that is gone</To>
      <Link href="https://example.com/seeds"><Text class="text-foreground">Where to get seeds</Text></Link>
      <Button onPress={() => nav.push({ name: "about", path: "/about" })}><Text>About us</Text></Button>
    </Page>
  );
}

mount(() => (
  <NavStack state={nav} class="flex-1" onChange={({ routes }) => UrlScheme.setUrl(routes[routes.length - 1]!.path)}>
    {(route) => <Shown route={route} />}
  </NavStack>
));
