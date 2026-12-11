# De avatar: route van /status tegenover de plugin, en het plan (10 dec 2026)

Vraag van Elmer (10 dec): op curtain.fit/status maak je eerst met schuifjes een 3D-pop (een skelet), zodat er nooit
een lichaam naar de AI gaat, alleen verhoudingen. Welke aanpak is beter, de statuspagina of de plugin, en waarom
hebben we in de plugin een andere route gekozen?

## 1. Wat beide routes werkelijk doen

Beide draaien dezelfde motor (`packages/avatar`, D42) en dezelfde twee API-routes (`/v1/renders/avatar`, `/wear`).
Wat het toestel verlaat is in beide gevallen hetzelfde: **een afbeelding van het 3D-figuur (verhoudingen, geen
getallen) en een uitsnede van het hoofd**, pas na "ja" (D19, D31.4). Geen lichaamsfoto, in geen van beide.

| | /status (curtain.fit) | Plugin (popup in de winkel) |
|---|---|---|
| Doel van de pagina | laten zien wat de motor kan | eerst de maat, dan de avatar |
| Eerste stap | "Voor wie is de avatar?" (vrouw/man) | lengte + gewicht (2 getallen) |
| Waar het figuur vandaan komt | 9 schuifjes: lengte, schouder, borst, taille, heup, arm, … | de maten van het maatadvies: geschat uit lengte en gewicht, of zelf ingevuld, of de camerascan |
| Ziet de klant het figuur? | ja, als draaibare 3D-pop vóór het bouwen | nee: het figuur wordt onzichtbaar gemaakt (`figureSnapshot`) |
| Maten in het figuur | 9 | 4 (lengte, borst, taille, heup); schouders en armen standaard |
| Wat naar de AI gaat | figuurbeeld + hoofd | figuurbeeld + hoofd (identiek) |
| Moeite | hoog (schuiven per maat) | laag (de maten zijn er al) |

## 2. Welke is beter?

**Voor privacy: gelijk.** Het "skelet" bestaat in beide routes; in de plugin zie je het alleen niet.

**Voor de getrouwheid van de verhoudingen: /status.** Negen maten en een pop die je ziet en kunt bijsturen geven een
avatar die beter klopt, vooral bij schouders en armen. De plugin vult die nu met standaardwaarden, en een schatting uit
lengte en gewicht mist bijvoorbeeld een brede of juist smalle bouw.

**Voor een winkel: de plugin.** Een klant komt voor de maat en heeft daarvoor 30 seconden. Negen schuifjes vóór het
eerste resultaat kosten conversie, terwijl de maten na het maatadvies al op het toestel staan. Waarde vóór moeite
(UXcel/Appcues "gradual engagement"): eerst de maat, dan de avatar.

**Waarom we in de plugin een andere route kozen (D42, D49, D51):** /status is een demonstratie voor merken en
investeerders: daar is het figuur het verhaal. In de winkel is de maat het verhaal en is de avatar een extraatje. De
maten hoefden niet opnieuw gevraagd te worden, dus bouwden we het figuur stil uit wat er al lag.

**Het beste van beide (aanbeveling, D54):** de plugin houdt de korte start, maar laat in de avatarstap het figuur zien
dat verstuurd wordt ("Dit sturen we: dit figuur en je hoofd. Geen getallen, geen foto van je lichaam."), met
"Pas mijn figuur aan" eronder: drie schuifjes (schouders, taille, heupen), vooraf ingevuld uit het advies. Dat geeft
de controle en het vertrouwen van /status zonder de drempel vooraf. Schouderbreedte gaat mee naar het figuur.

## 3. Wat er misging met jouw avatar (en wat nu anders is)

Je maakte een avatar als man met donkere huid. Je profiel stond nog op "Women's figure". Mijn regel uit D50 verborg een
bewaarde avatar zodra die het niet eens was met het profiel. Daarna toonde de popup de getekende standaardfiguur: een
vrouw met lichte huid. Op deze computer staat bovendien nog een vrouwelijke avatar van 9 dec 17:48 (UTC), van vóór
de figuurvraag; de mannelijke is hier nooit bewaard (waarschijnlijk op je telefoon gemaakt).

**D52, nu gebouwd:**
1. De bewaarde avatar wordt altijd getoond; hij wordt nooit meer verborgen.
2. Een avatar gemaakt sinds de figuurvraag (10 dec 00:13 +08:00) bepaalt "Body type": het profiel volgt het figuur
   van de avatar, en het maatadvies wordt opnieuw geschat (een camerascan houdt zijn maten).
3. De huidskleur uit de gezichtsscan gaat mee met de avatar; zonder eigen kleurkeuze neemt de tekening die kleur.
4. Oudere avatars (van vóór de figuurvraag) veranderen niets aan het profiel. Maak er één keer een nieuwe; daarna
   blijft het goed.

Nog per winkel apart (bewust, D42): een avatar op de Shopify-demo is niet dezelfde als die op de Woo-demo, en de avatar
van /status staat los van de plugin. Zie punt 5.

## 4. Breder (D53, nu gebouwd)

De popup van de SDK is tot 1040 px breed, de inhoud was 560 px. Nu: het resultaat gebruikt tot 960 px. Daarin staan
figuur, pasvorm en avatar naast elkaar boven de vouw. Formulieren en meldingen blijven een leesbare kolom van 560 px.
Op de telefoon verandert niets.

## 5. Plan, op volgorde

1. **Nu live (D52/D53):** avatar onthouden + breder. Daarna één keer een nieuwe avatar maken op de telefoon.
2. **D54, figuur zichtbaar en bij te sturen** in de avatarstap van de plugin, zoals hierboven. Hergebruik van
   `figure3d.ts`/schuifjes van /status. Zonder WebGL: geen preview, wel de tekst.
3. **Assistent stap 2: "In jouw maat"** bij de suggesties (maattabellen van die producten, advies op het toestel).
4. **Fase E-prototype: de avatar als productfoto** op de demo-winkels (de SDK zet het beeld als eerste of tweede foto
   in de galerij, alleen op het toestel, label "AI-estimate").
5. **Eén avatar voor alle winkels op Curtain?** Kan technisch (één opslag op app.curtain.fit), maar raakt de
   privacybelofte "per winkel" (D42) en vraagt de jurist. Besluit van jou, niet nu.
6. **Fase C** (jan–mrt): de maat zichtbaar in het beeld; GPU + jij.

## 6. Waar Gemini of Qwen kan helpen

- **Gemini (al in gebruik):** Nano Banana 2 (Google) maakt nu al de avatar en het kledingstuk erop, via fal. Extra nut:
  Gemini als **automatische keurmeester** na elke render. Hij controleert huidskleur, figuur (man/vrouw) en gezicht
  tegen de scan voordat iets getoond wordt. Dat vangt een avatar die tijdens het passen "verschuift". Kost een
  API-sleutel van Google (of via fal) en een besluit over het versturen van het hoofd naar een tweede verwerker (jurist).
- **Qwen (Qwen-Image-Edit):** open gewichten, dus zelf te draaien op de GPU van fase C. Goed als tweede beeldmodel om
  te vergelijken op kosten en getrouwheid, en om later onafhankelijk van fal te worden. Niet nodig voor de stappen
  hierboven.
- **Voor het bouwen zelf** (code, tests, uitrol) is geen ander model nodig.
