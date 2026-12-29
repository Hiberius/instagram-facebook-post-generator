# Security

## Reporting a problem

Please do not open a public issue. Use **Security → Report a vulnerability** on the GitHub page of this repository. Describe what you did and what happened; a small page that shows the problem helps a lot.

Only the latest version receives fixes.

## What the app protects you from

**A hostile website that you paste.**

- Only `http` and `https`, only ports 80 and 443, no user names in the address.
- Every connection is checked against the resolved address, and the address that was checked is the one used. This computer, private networks, link-local and cloud metadata addresses are refused, in IPv4 and IPv6. So are the public-looking IPv6 addresses that devices have at home: they are recognised by the network they share with this computer.
- The browser that opens the page has one way out: a local proxy that applies the same check to every request, redirect and WebSocket. WebRTC and QUIC, which would go around it, are kept off the network.
- The Chromium sandbox stays on. Each reading uses a new browser without cookies, downloads or service workers, and has limits on time and traffic.
- What comes back from the page is checked against a schema: lengths, counts and types. It is drawn as text and never inserted as HTML. Control characters are removed. `robots.txt` is read without regular expressions, so a crafted file cannot freeze the app.
- Only JPG, PNG, WebP, AVIF and GIF files are opened, recognised by their first bytes. They are decoded with size limits and saved again without metadata.
- The app does not disguise itself, solve CAPTCHAs or accept cookies for you.

**Another website open in your browser.**

- The app listens on `127.0.0.1` only and answers only to `localhost` names, so a domain that points to your computer gets nothing.
- Requests that come from other websites are refused, and changes also need a header that those websites cannot send.
- The interface has a strict Content Security Policy, without inline scripts.

**An AI service, if you connect one.**

- The key is read from the environment, stays on the server side and is only sent to the service it belongs to. Plain `http` is refused unless the service is on your computer.
- Sentences from the website are passed as data, separate from the instructions. The answer can only change texts: design, photos, files and customer reviews are out of its reach.

## What it does not do

It does not know the public address of your router. Most home routers do not answer there, but if yours shows its settings page to the internet, a pasted website could open it as anybody else could.

There are no user accounts. Anyone who can use your computer can use the app, and it must not be exposed to the internet or to a shared network.

`IFPG_NO_SANDBOX=1` turns the Chromium sandbox off. It exists for containers that cannot run it. Do not use it on your own computer.
