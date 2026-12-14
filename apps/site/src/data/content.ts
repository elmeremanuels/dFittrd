import { html } from '../lib/html.ts';
import { type Qa } from '../lib/components.ts';
import { L } from '../lib/i18n.ts';

/** The questions of /faq/ (and the home page's short list), drawn per language (D39). */
export function faq(): Qa[] {
  return [
    {
      q: L('Is Curtain live?', 'Is Curtain al live?'),
      a: L(
        html`<p>Not yet for everyone. It's built and tested in our demo store, and we're setting it up with our first pilot shop. <a href="/waitlist/">Join the waitlist</a> and we'll tell you when you can install it.</p>`,
        html`<p>Nog niet voor iedereen. Het is gebouwd en getest in onze demowinkel, en we zetten het nu op bij onze eerste pilotwinkel. <a href="/waitlist/">Zet je op de wachtlijst</a>, dan laten we weten wanneer je het kunt installeren.</p>`,
      ),
    },
    {
      q: L('Which platforms do you support?', 'Welke platforms ondersteunen jullie?'),
      a: L(
        html`<p>Shopify (a theme block you add in the theme editor) and WooCommerce (a WordPress plugin). Using another platform? Tell us on the waitlist form.</p>`,
        html`<p>Shopify (een themablok dat je toevoegt in de thema-editor) en WooCommerce (een WordPress-plugin). Werk je met een ander platform? Laat het weten via het wachtlijstformulier.</p>`,
      ),
    },
    {
      q: L('Do my shoppers need an app or an account?', 'Hebben mijn klanten een app of een account nodig?'),
      a: L(html`<p>No. Everything happens in an overlay on your product page. No download, no sign-up.</p>`, html`<p>Nee. Alles gebeurt in een venster op je productpagina. Niets downloaden, niet aanmelden.</p>`),
    },
    {
      q: L('Where does the size come from?', 'Waar komt de maat vandaan?'),
      a: L(
        html`<p>From your own size chart and what the shopper tells us, worked out by our fit engine on their device. You choose a chart from our templates or enter your own.</p>`,
        html`<p>Uit je eigen maattabel en wat de klant ons vertelt, uitgerekend door onze pasvorm-engine op het toestel van de klant. Je kiest een tabel uit onze sjablonen of vult je eigen tabel in.</p>`,
      ),
    },
    {
      q: L('Is the recommendation guaranteed?', 'Is het advies gegarandeerd?'),
      a: L(
        html`<p>No, and we won't pretend. It's advice: only as good as the size chart behind it and the details the shopper gives. Curtain shows how confident it is, and the shopper always chooses.</p>`,
        html`<p>Nee, en we doen ook niet alsof. Het is een advies: zo goed als de maattabel erachter en de gegevens die de klant invult. Curtain laat zien hoe zeker het is, en de klant kiest altijd zelf.</p>`,
      ),
    },
    {
      q: L('Do you see my customers’ measurements? Do I?', 'Zien jullie de maten van mijn klanten? En ik?'),
      a: L(
        html`<p>Neither of us does. Measurements stay on the shopper's device. We receive the recommended size and a random device number; you see totals. <a href="/privacy-promise/">Exactly what we store</a>.</p>`,
        html`<p>Geen van beiden. Maten blijven op het toestel van de klant. Wij krijgen de geadviseerde maat en een willekeurig toestelnummer; jij ziet totalen. <a href="/privacy-promise/">Precies wat we bewaren</a>.</p>`,
      ),
    },
    {
      q: L('What sizes and categories do the templates cover?', 'Welke maten en categorieën dekken de sjablonen?'),
      a: L(
        html`<p>Women's body charts for AU, UK, EU and US sizes, plus garment templates. For men's, kids' and other categories, add your own chart for now.</p>`,
        html`<p>Lichaamsmaattabellen voor dames in AU-, UK-, EU- en US-maten, plus sjablonen voor kledingmaten. Voor heren, kinderen en andere categorieën voeg je voorlopig je eigen tabel toe.</p>`,
      ),
    },
    {
      q: L('Do I need a developer?', 'Heb ik een developer nodig?'),
      a: L(
        html`<p>No code changes. On Shopify you add the block in the theme editor; on WooCommerce you upload the plugin and press Connect.</p>`,
        html`<p>Je hoeft geen code aan te passen. Op Shopify voeg je het blok toe in de thema-editor; op WooCommerce upload je de plugin en klik je op Connect.</p>`,
      ),
    },
    {
      q: L('What is the 3D estimate?', 'Wat is de 3D-inschatting?'),
      a: L(
        html`<p>A 3D version of your garment, built from your own front and back product photos and draped on a figure shaped by the shopper's measurements, on their phone. It's always labelled an estimate and will only appear for pieces you've approved. It is built, but not shown at any shop yet, our demo shops included: its shapes must get better first, and the approval screen is still being finished. <a href="/3d/">How it's made</a>.</p>`,
        html`<p>Een 3D-versie van je kledingstuk, gemaakt van je eigen productfoto’s van voren en van achteren, en gedrapeerd op een figuur met de maten van de klant, op diens telefoon. Het staat altijd als inschatting gelabeld en verschijnt alleen bij stukken die jij hebt goedgekeurd. Het is gebouwd, maar nog bij geen enkele winkel te zien, ook niet in onze demowinkels: de vormen moeten eerst beter, en het goedkeuringsscherm wordt nog afgemaakt. <a href="/3d/">Hoe het gemaakt wordt</a>.</p>`,
      ),
    },
    {
      q: L('What happens if I cancel or uninstall?', 'Wat gebeurt er als ik opzeg of de app verwijder?'),
      a: L(
        html`<p>Your product page keeps working; the button simply goes away. On Shopify, we delete your shop's data from our servers 48 hours after you uninstall. If you come back later, plan to set up your size charts again: the templates make that quick.</p>`,
        html`<p>Je productpagina blijft gewoon werken; alleen de knop verdwijnt. Op Shopify wissen we de gegevens van je winkel 48 uur na het verwijderen van onze servers. Kom je later terug, dan zet je je maattabellen opnieuw op: met de sjablonen gaat dat snel.</p>`,
      ),
    },
    {
      q: L('Will it slow my product page down?', 'Maakt het mijn productpagina trager?'),
      a: L(
        html`<p>The button is a small script, and the fit tool and the 3D view only load when a shopper taps.</p>`,
        html`<p>De knop is een klein script, en de pashulp en het 3D-beeld laden pas als een klant erop tikt.</p>`,
      ),
    },
  ];
}

export interface Story {
  id: string;
  kicker: string;
  title: string;
  dek: string;
  /** A photo or render; without one the card is typographic. */
  image?: string;
  /** The words set large on a typographic card (`*word*` in coral italic). */
  typeCard?: string;
  pos?: string;
}

export function stories(): Story[] {
  return [
    {
      id: 'privacy',
      kicker: 'Privacy',
      title: L('Why your measurements never leave your phone', 'Waarom je maten nooit je telefoon verlaten'),
      dek: L('How Curtain works out a size in the browser, and the short list of what we do receive.', 'Hoe Curtain een maat uitrekent in de browser, en het korte lijstje van wat we wel ontvangen.'),
      image: 'photos/white-curtain',
      pos: '50% 50%',
    },
    {
      id: 'charts',
      kicker: L('Size charts', 'Maattabellen'),
      title: L('Body chart or garment chart? The question that decides a size', 'Lichaamsmaten of kledingmaten? De vraag die een maat bepaalt'),
      dek: L(
        'A size chart can describe the body a size fits, or the garment itself. Mixing them up is where good sizes go wrong.',
        'Een maattabel kan het lichaam beschrijven dat in een maat past, of het kledingstuk zelf. Haal je die door elkaar, dan gaat een goede maat mis.',
      ),
      typeCard: L('Body *vs* garment', 'Lichaam *vs* kledingstuk'),
    },
    {
      id: 'engine',
      kicker: L('The 3D engine', 'De 3D-engine'),
      title: L('From two product photos to a 3D estimate (and why we call it an estimate)', 'Van twee productfoto’s naar een 3D-inschatting (en waarom we het een inschatting noemen)'),
      dek: L(
        'Inside our garment engine: a known mannequin, a known camera, and a merchant who signs off before anyone sees it.',
        'Een kijkje in onze kledingengine: een bekende paspop, een bekende camera, en een winkelier die tekent voordat iemand het ziet.',
      ),
      image: 'renders/engine-dress-L-col',
      pos: '50% 30%',
    },
  ];
}
