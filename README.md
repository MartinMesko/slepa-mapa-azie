# Slepá mapa Ázie

Interaktívna 3D slepá mapa Ázie na precvičenie do geografie (6. ročník). Učivo je rozdelené na témy:

- **Pobrežie** – polostrovy, ostrovy, oceány a moria, hranica s Európou (11 miest v poradí zo zošita, s nakreslenou hranicou).
- **Povrch** – pohoria, nížiny, púšte, plošiny, najvyšší a najnižší bod. Každé územie má na mape obrys ako na pracovnom liste.
- **Vodstvo** – 15 riek nakreslených na mape a 6 jazier.
- **Podnebie** – podnebné pásma, monzúny a tajfún.

Každá téma má vlastné skupiny miest, vlastný kvíz z poznámok a vlastné počítadlo zvládnutých miest.

**Spustiť:** https://martinmesko.github.io/slepa-mapa-azie/

## Režimy

- **Prehliadka** – ťukni na špendlík a mapa k nemu priletí aj s krátkou vetou na zapamätanie.
- **Nájdi** – aplikácia povie názov, ty ťukneš na správny špendlík.
- **Čo je to?** – mapa ukáže žltý špendlík, vyberieš zo štyroch možností.
- **Napíš to** – názov napíšeš sám (na dĺžňoch a mäkčeňoch nezáleží).
- **Poznámky** – otázky z učiva: hranice Ázie, oceány, cestovatelia.

Pokrok sa ukladá len v danom prehliadači.

## Na iPhone ako aplikácia

1. Otvor odkaz v **Safari**.
2. Ťukni na **Zdieľať** → **Pridať na plochu**.
3. Mapa sa potom spúšťa z ikony na celú obrazovku a po prvom otvorení funguje aj bez internetu.

## Úpravy

Zdrojový kód je v `src/`: aplikácia v `app.src.html`, témy, miesta a otázky v `items.js`. Nová téma znamená pridať riadok do `TOPICS`, skupiny do `CATS`, miesta do `ITEMS` a otázky do `NOTES`. Po úprave:

```bash
node tools/build.cjs
```

Vygeneruje `index.html` a `sw.js` pre GitHub Pages a do `dist/` jeden súbor na offline použitie. Ikony vytvorí `python3 tools/icons.py` (potrebuje Pillow).

Mapa má rovnaký tvar ako slepá mapa na školskom pracovnom liste: Lambertovo azimutálne plochojednaké zobrazenie so stredom 102,8° v. d. a 36,5° s. š. Stred a výrez som určil porovnaním s fotkou listu (zhoda 92 %). Pobrežie (`src/land.js`) generuje `tools/prep.cjs` z balíkov `world-atlas@2.0.2`, `topojson-client` a `polygon-clipping`; nastavenie zobrazenia je na začiatku toho skriptu. Ten istý skript vyreže z pevniny jazerá a zapíše rieky do `src/rivers.js`; berie ich z `tools/data/asia-water.json`, ktorý z Natural Earth vytiahol `tools/extract-water.cjs`.

## Zdroje

- Mapové dáta: [Natural Earth](https://www.naturalearthdata.com/) (voľné dielo): pobrežie cez balík `world-atlas`, rieky a jazerá z vrstiev 1:50m. Aralské jazero má starší, väčší obrys, aký býva na školských mapách.
- 3D grafika: [three.js](https://threejs.org/) r128, licencia MIT.
