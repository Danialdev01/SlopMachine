import { Form, NavLink, Outlet } from "react-router";
import { LogOut } from "lucide-react";
import { requireUser } from "../../server/auth.ts";
import "../styles/connections.css";
import type { Route } from "./+types/shell";

export async function loader({ request }: Route.LoaderArgs) {
  return { person: await requireUser(request, { allowTemporaryPassword: true }) };
}

export default function Shell({ loaderData: { person } }: Route.ComponentProps) {
  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="bar">
        <NavLink to="/" className="wordmark">SlopMachine</NavLink>
        <nav aria-label="Main">
          <NavLink to="/" end>Videos</NavLink>
          {person.isAdmin && <><NavLink to="/connections">Connections</NavLink><NavLink to="/settings">Settings</NavLink><NavLink to="/people">People</NavLink></>}
          <NavLink to="/account">Account</NavLink>
        </nav>
        <Form method="post" action="/sign-out"><button className="plain" aria-label="Sign out"><LogOut size={18} aria-hidden /><span>Sign out</span></button></Form>
      </header>
      <main id="content"><Outlet /></main>
    </>
  );
}
