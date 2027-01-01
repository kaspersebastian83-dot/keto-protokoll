// The one page of the sender: the address to copy into the app, shown until a device is signed in.
const shell = body => `<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Keto-Erinnerung</title>
<style>:root{color-scheme:light dark}body{max-width:34rem;margin:0 auto;padding:2rem 1.25rem;font:17px/1.5 system-ui,sans-serif}
h1{font-size:1.5rem;line-height:1.2}code{display:block;padding:.9rem;border:1px solid color-mix(in srgb,currentColor 25%,transparent);border-radius:.75rem;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
button{width:100%;min-height:3rem;margin:1rem 0;border:0;border-radius:2rem;background:#0b57c2;color:#fff;font:600 1rem system-ui,sans-serif}</style>${body}</html>`;

export const page = address => shell(address
  ? `<h1>Dein Sender läuft</h1><p>Kopiere diese Adresse und füge sie in der Keto-App ein: Mehr → Einstellungen → Erinnerung.</p>
<code id="a">${address}</code><button id="b">Adresse kopieren</button><p>Die Adresse ist wie ein Schlüssel. Gib sie nicht weiter.</p>
<script>document.getElementById('b').onclick=async e=>{try{await navigator.clipboard.writeText(document.getElementById('a').textContent);e.target.textContent='Kopiert'}catch(x){e.target.textContent='Bitte die Adresse oben antippen und kopieren'}}</script>`
  : '<h1>Dein Sender läuft</h1><p>Ein Gerät ist angemeldet. Die Adresse wird deshalb nicht mehr gezeigt. Sie erscheint wieder, sobald die Erinnerung in der App ausgeschaltet ist.</p>');
