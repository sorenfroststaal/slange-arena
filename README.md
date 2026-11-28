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

## Controllerlobby og korte runder

- Tryk **A/kryds** for at tilslutte dig og melde klar. Tryk igen for at skifte status. **X/firkant** skifter farve, **Y/trekant** skifter mønster, og **B/cirkel** fjerner klar-status.
- Alle aktive controllere kan styre lobby, pause og resultater med D-pad eller venstre stick. Brug op/ned til at vælge, venstre/højre til at ændre og A/kryds til at aktivere knapper. Start/Options starter kampen, når de tilmeldte controllere er klar.
- **Sidste slange · Bedst af 5** giver op til fem runder à 30 sekunder. Første til tre rundesejre vinder. En delt rundesejr giver ingen rundesejr. Efter fem runder afgør antallet af rundesejre serien, med delt sejr ved lighed.
- I **Flest point** blinker slangen et sekund efter genoplivning og kan passere gennem andre slanger i den tid. Kanten og sten er stadig farlige.
- Den valgfri **Guldpille** varsles i to sekunder og kan derefter samles i otte sekunder. Den giver fem point og fire kropsled.
- Lyd og vibration kan slås fra hver for sig. Vibration kræver en gamepad og en driver med støtte for det.

Navne kan skrives direkte i spillerlisten. Med en controller åbner **LB/L1** dit eget skærmtastatur. Brug D-pad og A/kryds til bogstaverne, B/cirkel til at slette og Start til at gemme. Kampbeskeder og slutstatistik bruger de valgte navne.

### Størrelser og controllerregistrering

Under **Kampregler** kan slangernes og pillernes visuelle størrelse vælges hver for sig. Begge står på 100 % som standard. Kollisions- og opsamlingsafstandene følger de samme regler ved alle visuelle størrelser.

**Controllerregistrering** står som standard på Automatisk. Spillet foretrækker SDL og kan bruge Electrons browserregistrering, når SDL ikke aktiverer en controller. Du kan også vælge en af metoderne manuelt i lobbyen. Tryk på en knap eller bevæg venstre stick, og se registreringsmetoden og controllernavnene under feltet. For 8BitDo Ultimate 2C Wireless angiver producenten 2,4 GHz-modtager eller USB-kabel til Windows.

Hver spiller kan vælge **Rolig**, **Normal** eller **Følsom** i sin spillerrække. Det styrer stickens dødfelt og, i 360°-tilstand, hvor hurtigt slangen drejer. Vælg **Tillad gennem egen krop** under Mutatorer, hvis selvkollisioner skal slås fra. Ved død bliver hvert synligt kropsled til én spiselig pille. Piller på samme sted kan samles på én gang og viser deres antal.

Windows-versionen indlæser de to relevante DirectInput-profiler til Ultimate 2C fra [SDL's controllerdatabase](https://github.com/libsdl-org/SDL/blob/main/src/joystick/SDL_gamepad_db.h) ud over SDL's indbyggede profiler. Steam Input kan fortsat bruges.
