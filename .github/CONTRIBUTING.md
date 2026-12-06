**Español** · [English](#english) · [Português](#portugues) · [Italiano](#italiano) · [Français](#francais) · [Deutsch](#deutsch)

# Cómo colaborar

Gracias por querer echar una mano. Flight World es un proyecto personal, pero cualquier aviso o idea
ayuda a que sus juegos vuelen mejor.

## Si juegas

Los fallos y las sugerencias de un juego van en su página, con sus plantillas: piden la versión, las
coordenadas y lo demás que hace falta para encontrarlo.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

Si es sobre un aparato o sobre la física, lo que más vale son datos reales: el manual del aparato,
fichas técnicas, fotos desde varios ángulos o vídeos de vuelo. Las prestaciones de cada aparato se
contrastan con datos reales, así que una idea con fuente llega antes.

## Avisar de un fallo en el código

Si falla al arrancarlo desde aquí, al compilarlo o en las pruebas, abre un issue en este repositorio
con la plantilla [**Fallo en el código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
el commit, el juego (edición), cómo lo arrancas y lo que sale en la consola.

## Cambiar el código

Antes de ponerte con algo grande, **abre un issue para hablarlo** con la plantilla
[**Propuesta para el código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose): así no
trabajas en algo que choque con lo que ya está en marcha. Los arreglos pequeños puedes mandarlos directamente.

### Arrancarlo

Necesitas [Node.js](https://nodejs.org/) 24 o más nuevo.

```sh
npm install
npm run dev
```

Se abre en <http://localhost:5173>. El escenario gratis (ortofoto y relieve) funciona sin nada más.
Para probar el 3D de Google, crea un archivo `.env.local` con tu clave:

```sh
VITE_GOOGLE_MAPS_API_KEY=tu-clave
```

La aplicación de escritorio se compila con [Tauri](https://tauri.app/) (`npm run app:build`), que
necesita además Rust. Para probar cambios no hace falta: con el navegador basta.

### Dónde va cada cosa

- `src/core/`: lo común a todos los juegos (el mundo, los gráficos, el tiempo, la red, el tráfico, los menús).
- `src/families/<familia>/`: lo propio de cada familia de aparatos (`gyro`, `glider`, `ultralight`): modelo de
  vuelo, fichas, colores, piloto simulado y ejercicios de la escuela. Sus modelos, en `public/models/<familia>/`.
- El núcleo no importa nada de una familia (lo que necesita lo recibe por `src/core/family.ts`):
  `npm run typecheck` lo comprueba.

### Antes de mandar el pull request

- `npm run typecheck` sin errores.
- Si tocas la **física** de un aparato: `npm run fdm-test:all`, y explica de dónde salen los datos nuevos.
- Si tocas los **accidentes**: `npm run crash-test`.
- Si tocas el **multijugador**: `npm run mp-test`.
- Los textos que ve el jugador van **en los seis idiomas**: español e inglés en `src/core/i18n.ts`, y portugués, italiano, francés y alemán en `src/core/locales/<idioma>.ts` (se juntan con `tools/i18n-merge.mjs`).
- Los comentarios van en español, como el resto del proyecto; los nombres del código (variables, funciones, tipos), en inglés.
- Una captura o un vídeo si el cambio se ve.

### Licencia

El proyecto usa la licencia [PolyForm Noncommercial 1.0.0](../LICENSE). Al mandar un pull request
aceptas que tu aportación se publique con esa misma licencia.

---

<a id="english"></a><a id="contributing"></a>

# Contributing

Thanks for wanting to lend a hand. Flight World is a personal project, but every report or idea helps
its games fly better.

## If you play

Bugs and suggestions about a game go on its page, with its templates: they ask for the version, the
coordinates and everything else needed to track it down.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

If it is about an aircraft or the physics, real data is worth the most: the aircraft's manual, spec
sheets, photos from several angles or flight videos. Each aircraft's performance is checked against
real data, so an idea with a source gets in sooner.

## Reporting a bug in the code

If it fails when running it from here, building it or in the tests, open an issue in this repository
with the [**Code bug**](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
template: the commit, the game (edition), how you start it and what the console shows.

## Changing the code

Before you start on anything big, **open an issue to discuss it** with the
[**Code proposal**](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
template: that way you don't work on something that clashes with what is already under way. Small fixes
can be sent straight away.

### Running it

You need [Node.js](https://nodejs.org/) 24 or newer.

```sh
npm install
npm run dev
```

It opens at <http://localhost:5173>. The free scenery (orthophoto and terrain) works with nothing else.
To try Google's 3D, create a `.env.local` file with your key:

```sh
VITE_GOOGLE_MAPS_API_KEY=your-key
```

The desktop app is built with [Tauri](https://tauri.app/) (`npm run app:build`), which also needs Rust.
You don't need it to try out changes: the browser is enough.

### Where everything goes

- `src/core/`: what all the games share (the world, the graphics, the weather, the network, the traffic, the menus).
- `src/families/<family>/`: what belongs to each aircraft family (`gyro`, `glider`, `ultralight`): flight
  model, spec sheets, colours, simulated pilot and school exercises. Their models, in `public/models/<family>/`.
- The core imports nothing from a family (whatever it needs comes in through `src/core/family.ts`):
  `npm run typecheck` checks it.

### Before sending the pull request

- `npm run typecheck` with no errors.
- If you touch an aircraft's **physics**: `npm run fdm-test:all`, and explain where the new data comes from.
- If you touch the **crashes**: `npm run crash-test`.
- If you touch **multiplayer**: `npm run mp-test`.
- Text the player sees goes **in all six languages**: Spanish and English in `src/core/i18n.ts`, and Portuguese, Italian, French and German in `src/core/locales/<language>.ts` (merged with `tools/i18n-merge.mjs`).
- Comments are in Spanish, like the rest of the project; code names (variables, functions, types) are in English.
- A screenshot or a video if the change is visible.

### License

The project uses the [PolyForm Noncommercial 1.0.0](../LICENSE) license. By sending a pull request you
agree that your contribution is published under that same license.

---

<a id="portugues"></a>

# Como colaborar

Obrigado por quereres dar uma ajuda. O Flight World é um projeto pessoal, mas qualquer aviso ou ideia
ajuda os seus jogos a voar melhor.

## Se jogas

As falhas e as sugestões de um jogo vão na página dele, com os seus modelos: pedem a versão, as
coordenadas e o resto do que é preciso para as encontrar.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

Se for sobre um aparelho ou sobre a física, o que mais vale são dados reais: o manual do aparelho,
fichas técnicas, fotos de vários ângulos ou vídeos de voo. As prestações de cada aparelho são
verificadas com dados reais, por isso uma ideia com fonte chega mais depressa.

## Avisar de uma falha no código

Se falhar ao executá-lo a partir daqui, ao compilá-lo ou nos testes, abre um issue neste repositório
com o modelo [**Erro no código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
o commit, o jogo (edição), como o executas e o que aparece na consola.

## Alterar o código

Antes de começares algo grande, **abre um issue para falarmos disso** com o modelo
[**Proposta para o código**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
assim não trabalhas em algo que choque com o que já está em curso. As correções pequenas podes enviá-las
diretamente.

### Executá-lo

Precisas do [Node.js](https://nodejs.org/) 24 ou mais recente.

```sh
npm install
npm run dev
```

Abre em <http://localhost:5173>. O cenário grátis (ortofoto e terreno) funciona sem mais nada.
Para experimentar o 3D da Google, cria um ficheiro `.env.local` com a tua chave:

```sh
VITE_GOOGLE_MAPS_API_KEY=a-tua-chave
```

A aplicação de computador compila-se com o [Tauri](https://tauri.app/) (`npm run app:build`), que
precisa também de Rust. Para testar alterações não é preciso: o navegador basta.

### Onde vai cada coisa

- `src/core/`: o que é comum a todos os jogos (o mundo, os gráficos, o tempo, a rede, o trânsito, os menus).
- `src/families/<família>/`: o que é próprio de cada família de aparelhos (`gyro`, `glider`, `ultralight`):
  modelo de voo, fichas, cores, piloto simulado e exercícios da escola. Os seus modelos, em `public/models/<família>/`.
- O núcleo não importa nada de uma família (o que precisa recebe-o através de `src/core/family.ts`):
  `npm run typecheck` verifica-o.

### Antes de enviar o pull request

- `npm run typecheck` sem erros.
- Se mexeres na **física** de um aparelho: `npm run fdm-test:all`, e explica de onde vêm os dados novos.
- Se mexeres nos **acidentes**: `npm run crash-test`.
- Se mexeres no **multijogador**: `npm run mp-test`.
- Os textos que o jogador vê vão **nas seis línguas**: espanhol e inglês em `src/core/i18n.ts`, e português, italiano, francês e alemão em `src/core/locales/<língua>.ts` (juntam-se com `tools/i18n-merge.mjs`).
- Os comentários vão em espanhol, como o resto do projeto; os nomes do código (variáveis, funções, tipos), em inglês.
- Uma captura de ecrã ou um vídeo se a alteração se vir.

### Licença

O projeto usa a licença [PolyForm Noncommercial 1.0.0](../LICENSE). Ao enviar um pull request aceitas
que o teu contributo seja publicado com essa mesma licença.

---

<a id="italiano"></a>

# Come collaborare

Grazie per voler dare una mano. Flight World è un progetto personale, ma ogni segnalazione o idea aiuta
i suoi giochi a volare meglio.

## Se giochi

Gli errori e i suggerimenti su un gioco vanno sulla sua pagina, con i suoi modelli: chiedono la
versione, le coordinate e tutto il resto che serve per trovarlo.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

Se riguarda un velivolo o la fisica, la cosa più preziosa sono i dati reali: il manuale del velivolo,
schede tecniche, foto da più angolazioni o video di volo. Le prestazioni di ogni velivolo vengono
confrontate con dati reali, quindi un'idea con una fonte arriva prima.

## Segnalare un errore nel codice

Se qualcosa non va quando lo avvii da qui, quando lo compili o nei test, apri una issue in questo
repository con il modello [**Bug nel codice**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
il commit, il gioco (edizione), come lo avvii e cosa compare nella console.

## Modificare il codice

Prima di metterti a lavorare su qualcosa di grosso, **apri una issue per parlarne** con il modello
[**Proposta per il codice**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
così non lavori a qualcosa che si scontra con ciò che è già in corso. Le correzioni piccole puoi
inviarle direttamente.

### Avviarlo

Ti serve [Node.js](https://nodejs.org/) 24 o più recente.

```sh
npm install
npm run dev
```

Si apre su <http://localhost:5173>. Lo scenario gratuito (ortofoto e rilievo) funziona senza nient'altro.
Per provare il 3D di Google, crea un file `.env.local` con la tua chiave:

```sh
VITE_GOOGLE_MAPS_API_KEY=la-tua-chiave
```

L'applicazione desktop si compila con [Tauri](https://tauri.app/) (`npm run app:build`), che richiede
anche Rust. Per provare le modifiche non serve: basta il browser.

### Dove va ogni cosa

- `src/core/`: ciò che è comune a tutti i giochi (il mondo, la grafica, il meteo, la rete, il traffico, i menu).
- `src/families/<famiglia>/`: ciò che è proprio di ogni famiglia di velivoli (`gyro`, `glider`, `ultralight`):
  modello di volo, schede, colori, pilota simulato ed esercizi della scuola. I loro modelli, in `public/models/<famiglia>/`.
- Il nucleo non importa nulla da una famiglia (ciò che gli serve lo riceve tramite `src/core/family.ts`):
  `npm run typecheck` lo verifica.

### Prima di inviare la pull request

- `npm run typecheck` senza errori.
- Se tocchi la **fisica** di un velivolo: `npm run fdm-test:all`, e spiega da dove vengono i nuovi dati.
- Se tocchi gli **incidenti**: `npm run crash-test`.
- Se tocchi il **multigiocatore**: `npm run mp-test`.
- I testi che vede il giocatore vanno **in tutte e sei le lingue**: spagnolo e inglese in `src/core/i18n.ts`, e portoghese, italiano, francese e tedesco in `src/core/locales/<lingua>.ts` (si uniscono con `tools/i18n-merge.mjs`).
- I commenti vanno in spagnolo, come il resto del progetto; i nomi nel codice (variabili, funzioni, tipi), in inglese.
- Uno screenshot o un video se la modifica si vede.

### Licenza

Il progetto usa la licenza [PolyForm Noncommercial 1.0.0](../LICENSE). Inviando una pull request accetti
che il tuo contributo venga pubblicato con questa stessa licenza.

---

<a id="francais"></a>

# Comment contribuer

Merci de vouloir donner un coup de main. Flight World est un projet personnel, mais chaque signalement
ou idée aide ses jeux à mieux voler.

## Si vous jouez

Les bugs et les suggestions concernant un jeu se signalent sur sa page, avec ses modèles : ils demandent
la version, les coordonnées et tout ce qu'il faut pour retrouver le problème.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

S'il s'agit d'un appareil ou de la physique, ce qui compte le plus, ce sont les données réelles : le
manuel de l'appareil, des fiches techniques, des photos sous plusieurs angles ou des vidéos de vol. Les
performances de chaque appareil sont vérifiées par rapport à des données réelles, donc une idée avec une
source arrive plus vite.

## Signaler un bug dans le code

Si quelque chose échoue quand vous le lancez depuis ici, quand vous le compilez ou dans les tests,
ouvrez une issue dans ce dépôt avec le modèle [**Bug dans le code**](https://github.com/Marius-Romanus/flight-world/issues/new/choose) :
le commit, le jeu (édition), comment vous le lancez et ce qui s'affiche dans la console.

## Modifier le code

Avant de vous lancer dans quelque chose d'important, **ouvrez une issue pour en discuter** avec le modèle
[**Proposition pour le code**](https://github.com/Marius-Romanus/flight-world/issues/new/choose) :
ainsi, vous ne travaillez pas sur quelque chose qui entre en conflit avec ce qui est déjà en cours. Les
petites corrections peuvent être envoyées directement.

### Le lancer

Il vous faut [Node.js](https://nodejs.org/) 24 ou plus récent.

```sh
npm install
npm run dev
```

Il s'ouvre sur <http://localhost:5173>. Le décor gratuit (orthophoto et relief) fonctionne sans rien
d'autre. Pour essayer la 3D de Google, créez un fichier `.env.local` avec votre clé :

```sh
VITE_GOOGLE_MAPS_API_KEY=votre-cle
```

L'application de bureau se compile avec [Tauri](https://tauri.app/) (`npm run app:build`), qui demande en
plus Rust. Ce n'est pas nécessaire pour tester des modifications : le navigateur suffit.

### Où va chaque chose

- `src/core/` : ce qui est commun à tous les jeux (le monde, les graphismes, la météo, le réseau, le trafic, les menus).
- `src/families/<famille>/` : ce qui est propre à chaque famille d'appareils (`gyro`, `glider`, `ultralight`) :
  modèle de vol, fiches, couleurs, pilote simulé et exercices de l'école. Leurs modèles, dans `public/models/<famille>/`.
- Le noyau n'importe rien d'une famille (ce dont il a besoin, il le reçoit par `src/core/family.ts`) :
  `npm run typecheck` le vérifie.

### Avant d'envoyer la pull request

- `npm run typecheck` sans erreurs.
- Si vous touchez à la **physique** d'un appareil : `npm run fdm-test:all`, et expliquez d'où viennent les
  nouvelles données.
- Si vous touchez aux **accidents** : `npm run crash-test`.
- Si vous touchez au **multijoueur** : `npm run mp-test`.
- Les textes que voit le joueur sont **dans les six langues** : espagnol et anglais dans `src/core/i18n.ts`, et portugais, italien, français et allemand dans `src/core/locales/<langue>.ts` (fusionnés avec `tools/i18n-merge.mjs`).
- Les commentaires sont en espagnol, comme le reste du projet ; les noms dans le code (variables, fonctions, types), en anglais.
- Une capture d'écran ou une vidéo si la modification se voit.

### Licence

Le projet utilise la licence [PolyForm Noncommercial 1.0.0](../LICENSE). En envoyant une pull request,
vous acceptez que votre contribution soit publiée sous cette même licence.

---

<a id="deutsch"></a>

# Mitmachen

Danke, dass du mithelfen willst. Flight World ist ein privates Projekt, aber jede Meldung und jede Idee
hilft seinen Spielen, besser zu fliegen.

## Wenn du spielst

Fehler und Vorschläge zu einem Spiel gehören auf seine Seite, mit seinen Vorlagen: Sie fragen nach der
Version, den Koordinaten und allem anderen, was nötig ist, um das Problem zu finden.

- [**Autogiro**](https://github.com/Marius-Romanus/autogiro/issues/new/choose)

Geht es um ein Luftfahrzeug oder um die Physik, sind echte Daten am wertvollsten: das Handbuch des
Luftfahrzeugs, Datenblätter, Fotos aus mehreren Blickwinkeln oder Flugvideos. Die Flugleistungen jedes
Luftfahrzeugs werden mit echten Daten abgeglichen, deshalb kommt eine Idee mit Quelle schneller ins Spiel.

## Einen Fehler im Code melden

Wenn etwas beim Starten von hier aus, beim Kompilieren oder in den Tests schiefgeht, eröffne ein Issue in
diesem Repository mit der Vorlage [**Fehler im Code**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
der Commit, das Spiel (Edition), wie du es startest und was in der Konsole erscheint.

## Den Code ändern

Bevor du dich an etwas Größeres machst, **eröffne ein Issue, um es zu besprechen**, mit der Vorlage
[**Vorschlag für den Code**](https://github.com/Marius-Romanus/flight-world/issues/new/choose):
So arbeitest du nicht an etwas, das mit dem kollidiert, was schon im Gange ist. Kleine Korrekturen kannst
du direkt schicken.

### Starten

Du brauchst [Node.js](https://nodejs.org/) 24 oder neuer.

```sh
npm install
npm run dev
```

Es öffnet sich unter <http://localhost:5173>. Die kostenlose Szenerie (Orthofoto und Gelände) läuft ohne
weiteres. Um das 3D von Google auszuprobieren, leg eine Datei `.env.local` mit deinem Schlüssel an:

```sh
VITE_GOOGLE_MAPS_API_KEY=dein-schluessel
```

Die Desktop-App wird mit [Tauri](https://tauri.app/) kompiliert (`npm run app:build`), das zusätzlich
Rust braucht. Um Änderungen auszuprobieren, ist das nicht nötig: Der Browser reicht.

### Wo was hingehört

- `src/core/`: was alle Spiele gemeinsam haben (die Welt, die Grafik, das Wetter, das Netzwerk, der Verkehr, die Menüs).
- `src/families/<familie>/`: was zu jeder Luftfahrzeugfamilie gehört (`gyro`, `glider`, `ultralight`):
  Flugmodell, Datenblätter, Farben, simulierter Pilot und Übungen der Flugschule. Ihre Modelle liegen in
  `public/models/<familie>/`.
- Der Kern importiert nichts aus einer Familie (was er braucht, bekommt er über `src/core/family.ts`):
  `npm run typecheck` prüft das.

### Bevor du den Pull Request schickst

- `npm run typecheck` ohne Fehler.
- Wenn du die **Physik** eines Luftfahrzeugs änderst: `npm run fdm-test:all`, und erkläre, woher die
  neuen Daten stammen.
- Wenn du die **Unfälle** änderst: `npm run crash-test`.
- Wenn du den **Mehrspieler** änderst: `npm run mp-test`.
- Texte, die der Spieler sieht, kommen **in allen sechs Sprachen**: Spanisch und Englisch in `src/core/i18n.ts`, Portugiesisch, Italienisch, Französisch und Deutsch in `src/core/locales/<sprache>.ts` (zusammengeführt mit `tools/i18n-merge.mjs`).
- Kommentare sind auf Spanisch, wie der Rest des Projekts; Namen im Code (Variablen, Funktionen, Typen) auf Englisch.
- Ein Screenshot oder ein Video, wenn man die Änderung sieht.

### Lizenz

Das Projekt steht unter der Lizenz [PolyForm Noncommercial 1.0.0](../LICENSE). Wenn du einen Pull
Request schickst, bist du einverstanden, dass dein Beitrag unter derselben Lizenz veröffentlicht wird.
