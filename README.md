# Slange Arena

Et originalt lokalt slangespil til en fælles skærm. Saml mad, voks, og undgå de andre slanger. Hele banen er synlig fra nedtælling til resultat.

## Spil på Windows

Installér Slange Arena med `Slange-Arena-Setup.exe`, og start den fra startmenuen. Spillet åbner i fuld skærm og kører offline. F11 skifter mellem vindue og fuld skærm.

Aktivér op til fem lokale spillere i menuen. Tilslut gamepads via kabel eller Bluetooth. Tryk på en knap på hver controller i den rækkefølge, I vil spille. Brug **Fordel gamepads** til at tildele dem eller vælg styring for hver spiller. Gamepads og tastatur kan blandes. Hvis en controller mister forbindelsen, sættes kampen på pause. Tilslut den igen og tryk på en knap. Gå tilbage til spilleropsætningen, hvis controlleren får et andet nummer.

| Handling | Gamepad |
| --- | --- |
| Styr slangen | Venstre analogpind eller D-pad |
| Turbo | Nederste actionknap (A / kryds) eller højre trigger |
| Pause, fortsæt eller spil igen | Start / Menu / Options |

Taster for hver spiller står i spilleropsætningen. Esc sætter kampen på pause. På dansk tastatur ligger spiller 2's tast til turbo på den fysiske tast efter punktum, typisk bindestreg. Numpad kræver et numerisk tastatur.

## Kampregler

- Spis de orange madpiller for at få ét point og vokse to led over de næste træk.
- Rammer du en anden slanges krop, ryger du ud, og den anden får tre point. Ved frontalkollision ryger begge ud. En slange, der ryger ud, efterlader madpiller på banen.
- **Flest point** lader dig beholde dine point og komme tilbage som en lille slange efter ca. 1,5 sekunder. Spillet venter lidt længere, hvis der mangler et frit sted at starte.
- **Sidste slange** giver sejren til sidste overlevende. Her er der ingen genoplivning. Hvis flere overlever tidsgrænsen, afgør point stillingen blandt dem.
- Tilføj 0–10 bots og vælg Let, Normal eller Svær. Vælg også tid, tempo og banestørrelse.
- Kombinér åbne kanter, sten, ekstra mad og turbo efter behov. Ved åbne kanter kommer slangen ind fra den modsatte side. Turbomåleren viser din energi. Slip turboknappen for at kunne bruge turbo igen efter en fuld afladning.
- Navn, farve og skindmønster vælges individuelt. Appen husker den seneste opsætning lokalt.

## Kør fra kildekoden

Med Node.js 24 installeret:

```sh
npm ci
npm start
```

På Windows x64 bygger `npm run build:win` installationsfilen under `dist/`. En push af et versionstag som `v0.1.0` udgiver installationsfilen via GitHub Actions. `npm test` kører de automatiserede test af spillereglerne.

Du kan åbne `index.html` lokalt for at prøve spillet med browserens gamepad-understøttelse. Desktopappen bruger [SDL via @kmamal/sdl](https://github.com/kmamal/node-sdl) til gamepads. De konkrete controllere, drivere og forbindelsestyper afgør, hvor mange Windows og SDL genkender samtidig. Spillets grafik og mekanik er skrevet til Slange Arena.

Fri 360°-styring er valgt fra start. Brug venstre analogpind til at sigte, eller kombinér to retningstaster for at køre diagonalt. Slangen fortsætter i samme retning, når du slipper. Vælg **Klassisk 90°** under **Styring** for at spille med vinkelrette sving. Begge styringer kan bruges med begge kamptyper.
