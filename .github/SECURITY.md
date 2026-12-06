**Español** · [English](#english) · [Português](#portugues) · [Italiano](#italiano) · [Français](#francais) · [Deutsch](#deutsch)

# Seguridad

Este repositorio tiene el código de todos los juegos de la familia (Autogiro, Planeador…); los
instaladores y las actualizaciones se publican en la página de cada juego.

## Versiones con soporte

Solo la **última versión de cada juego** y la rama `main` de este repositorio. Los juegos se actualizan
solos al abrirlos, así que los arreglos de seguridad salen en una versión nueva y no se aplican a las
anteriores.

## Cómo avisar de un fallo de seguridad

**No abras un issue público.** Avísalo en privado desde
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
en la página de Autogiro, aunque el fallo esté en el código común o afecte a otro juego. Solo lo vemos
tú y yo hasta que esté arreglado.

Cuenta qué has encontrado, cómo se reproduce, en qué juego, versión (o commit) y sistema, y qué podría
hacer alguien que lo aprovechara. Es un proyecto personal y no hay plazos fijos, pero los avisos de
seguridad van por delante de todo lo demás. Cuando esté arreglado saldrá en las novedades de la
versión, con tu nombre si quieres.

## Qué cuenta como fallo de seguridad

- Una forma de que el **actualizador automático** instale algo que no sea una versión oficial.
  Las actualizaciones van firmadas y el juego rechaza las que no llevan la firma.
- Una forma de **ejecutar código** o de leer o escribir archivos en el ordenador de un jugador, por
  ejemplo desde una sala o el chat del **multijugador**.
- Que la **clave de Google** que guardas en el juego pueda llegar a alguien que no sea Google.
- Un instalador, AppImage, .deb o .rpm de la página de versiones de un juego que no sea el que se publicó.

## Qué no

- Fallos sin riesgo para nadie (se cae, algo se ve mal, la física no cuadra): para eso están las
  [plantillas de este repositorio](https://github.com/Marius-Romanus/flight-world/issues/new/choose) o,
  si juegas, las de la página del juego.
- Problemas de los servicios de los que tiran los juegos (Google, OpenStreetMap, IGN/PNOA, Esri…):
  avisa a quien lo mantiene.
- Copias de los juegos descargadas de otro sitio. Descárgalos solo de la página de versiones de cada juego.

---

<a id="english"></a><a id="security-policy"></a>

# Security policy

This repository holds the code of every game in the family (Autogiro, Planeador…); installers and
updates are published on each game's page.

## Supported versions

Only the **latest release of each game** and this repository's `main` branch. The games update
themselves when you open them, so security fixes ship in a new release and are not applied to older ones.

## How to report a security issue

**Don't open a public issue.** Report it privately through
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
on Autogiro's page, even if the issue is in the shared code or affects another game. Only you and I can
see it until it is fixed.

Tell me what you found, how to reproduce it, in which game, version (or commit) and operating system,
and what someone exploiting it could do. This is a personal project with no fixed deadlines, but
security reports come before everything else. Once it is fixed it will be listed in the release notes,
with your name if you want.

## What counts as a security issue

- A way to make the **auto-updater** install anything other than an official release.
  Updates are signed and the game rejects any that don't carry the signature.
- A way to **run code** or to read or write files on a player's computer, for example from a room or
  the chat in **multiplayer**.
- The **Google key** you store in the game reaching anyone other than Google.
- An installer, AppImage, .deb or .rpm on a game's releases page that isn't the one that was published.

## What doesn't

- Bugs with no risk to anyone (it crashes, something looks wrong, the physics doesn't add up): that's
  what [this repository's templates](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
  are for or, if you play, the ones on the game's page.
- Problems in the services the games rely on (Google, OpenStreetMap, IGN/PNOA, Esri…):
  tell whoever maintains them.
- Copies of the games downloaded from anywhere else. Download them only from each game's releases page.

---

<a id="portugues"></a>

# Segurança

Este repositório tem o código de todos os jogos da família (Autogiro, Planeador…); os instaladores e as
atualizações são publicados na página de cada jogo.

## Versões suportadas

Só a **última versão de cada jogo** e o ramo `main` deste repositório. Os jogos atualizam-se sozinhos ao
abri-los, por isso as correções de segurança saem numa versão nova e não se aplicam às anteriores.

## Como avisar de uma falha de segurança

**Não abras um issue público.** Avisa em privado em
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
na página do Autogiro, mesmo que a falha esteja no código comum ou afete outro jogo. Só tu e eu a vemos
até estar corrigida.

Conta o que encontraste, como se reproduz, em que jogo, versão (ou commit) e sistema, e o que poderia
fazer alguém que a aproveitasse. É um projeto pessoal e não há prazos fixos, mas os avisos de segurança
passam à frente de tudo o resto. Quando estiver corrigida, aparecerá nas novidades da versão, com o teu
nome se quiseres.

## O que conta como falha de segurança

- Uma forma de o **atualizador automático** instalar algo que não seja uma versão oficial.
  As atualizações vão assinadas e o jogo rejeita as que não têm a assinatura.
- Uma forma de **executar código** ou de ler ou escrever ficheiros no computador de um jogador, por
  exemplo a partir de uma sala ou do chat do **multijogador**.
- Que a **chave da Google** que guardas no jogo possa chegar a alguém que não seja a Google.
- Um instalador, AppImage, .deb ou .rpm da página de versões de um jogo que não seja o que foi publicado.

## O que não conta

- Falhas sem risco para ninguém (fecha-se, algo aparece mal, a física não bate certo): para isso existem
  os [modelos deste repositório](https://github.com/Marius-Romanus/flight-world/issues/new/choose) ou,
  se jogas, os da página do jogo.
- Problemas dos serviços de que os jogos dependem (Google, OpenStreetMap, IGN/PNOA, Esri…):
  avisa quem os mantém.
- Cópias dos jogos descarregadas de outro sítio. Descarrega-os só da página de versões de cada jogo.

---

<a id="italiano"></a>

# Sicurezza

Questo repository contiene il codice di tutti i giochi della famiglia (Autogiro, Planeador…); i
programmi di installazione e gli aggiornamenti vengono pubblicati sulla pagina di ciascun gioco.

## Versioni supportate

Solo l'**ultima versione di ogni gioco** e il ramo `main` di questo repository. I giochi si aggiornano
da soli quando li apri, quindi le correzioni di sicurezza escono in una nuova versione e non si applicano
alle precedenti.

## Come segnalare un problema di sicurezza

**Non aprire una issue pubblica.** Segnalalo in privato da
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
sulla pagina di Autogiro, anche se il problema è nel codice comune o riguarda un altro gioco. Lo vediamo
solo tu e io finché non è risolto.

Racconta cosa hai trovato, come si riproduce, in quale gioco, versione (o commit) e sistema, e cosa
potrebbe fare chi lo sfruttasse. È un progetto personale e non ci sono tempi fissi, ma le segnalazioni
di sicurezza hanno la precedenza su tutto il resto. Quando sarà risolto comparirà nelle novità della
versione, con il tuo nome se vuoi.

## Cosa conta come problema di sicurezza

- Un modo per far installare all'**aggiornamento automatico** qualcosa che non sia una versione ufficiale.
  Gli aggiornamenti sono firmati e il gioco rifiuta quelli senza firma.
- Un modo per **eseguire codice** o per leggere o scrivere file sul computer di un giocatore, per esempio
  da una stanza o dalla chat del **multigiocatore**.
- Che la **chiave di Google** che salvi nel gioco possa arrivare a qualcuno che non sia Google.
- Un programma di installazione, AppImage, .deb o .rpm della pagina delle versioni di un gioco che non
  sia quello pubblicato.

## Cosa no

- Errori senza rischi per nessuno (si chiude, qualcosa si vede male, la fisica non torna): per questo ci
  sono i [modelli di questo repository](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
  o, se giochi, quelli della pagina del gioco.
- Problemi dei servizi su cui si appoggiano i giochi (Google, OpenStreetMap, IGN/PNOA, Esri…):
  avvisa chi li gestisce.
- Copie dei giochi scaricate da altri siti. Scaricali solo dalla pagina delle versioni di ciascun gioco.

---

<a id="francais"></a>

# Sécurité

Ce dépôt contient le code de tous les jeux de la famille (Autogiro, Planeador…) ; les installateurs et
les mises à jour sont publiés sur la page de chaque jeu.

## Versions prises en charge

Uniquement la **dernière version de chaque jeu** et la branche `main` de ce dépôt. Les jeux se mettent à
jour tout seuls à l'ouverture : les correctifs de sécurité sortent dans une nouvelle version et ne
s'appliquent pas aux précédentes.

## Comment signaler une faille de sécurité

**N'ouvrez pas d'issue publique.** Signalez-la en privé via
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
sur la page d'Autogiro, même si la faille se trouve dans le code commun ou concerne un autre jeu. Seuls
vous et moi la voyons jusqu'à ce qu'elle soit corrigée.

Expliquez ce que vous avez trouvé, comment la reproduire, dans quel jeu, quelle version (ou quel commit)
et sur quel système, et ce que pourrait faire quelqu'un qui l'exploiterait. C'est un projet personnel
sans délais fixes, mais les signalements de sécurité passent avant tout le reste. Une fois corrigée,
elle figurera dans les nouveautés de la version, avec votre nom si vous le souhaitez.

## Ce qui compte comme faille de sécurité

- Un moyen de faire installer par la **mise à jour automatique** autre chose qu'une version officielle.
  Les mises à jour sont signées et le jeu refuse celles qui ne portent pas la signature.
- Un moyen d'**exécuter du code** ou de lire ou d'écrire des fichiers sur l'ordinateur d'un joueur, par
  exemple depuis un salon ou le chat du **multijoueur**.
- Que la **clé Google** que vous enregistrez dans le jeu puisse parvenir à quelqu'un d'autre que Google.
- Un installateur, AppImage, .deb ou .rpm de la page des versions d'un jeu qui ne soit pas celui qui a
  été publié.

## Ce qui n'en est pas

- Les bugs sans risque pour personne (il plante, quelque chose s'affiche mal, la physique ne colle pas) :
  c'est à ça que servent les [modèles de ce dépôt](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
  ou, si vous jouez, ceux de la page du jeu.
- Les problèmes des services dont dépendent les jeux (Google, OpenStreetMap, IGN/PNOA, Esri…) :
  prévenez ceux qui les maintiennent.
- Les copies des jeux téléchargées ailleurs. Téléchargez-les uniquement depuis la page des versions de
  chaque jeu.

---

<a id="deutsch"></a>

# Sicherheit

Dieses Repository enthält den Code aller Spiele der Familie (Autogiro, Planeador…); Installer und
Updates werden auf der Seite des jeweiligen Spiels veröffentlicht.

## Unterstützte Versionen

Nur die **neueste Version jedes Spiels** und der Branch `main` dieses Repositorys. Die Spiele
aktualisieren sich beim Öffnen von selbst, deshalb erscheinen Sicherheitskorrekturen in einer neuen
Version und werden nicht auf ältere übertragen.

## Wie du eine Sicherheitslücke meldest

**Eröffne kein öffentliches Issue.** Melde sie vertraulich über
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
auf der Seite von Autogiro, auch wenn die Lücke im gemeinsamen Code steckt oder ein anderes Spiel
betrifft. Nur du und ich sehen die Meldung, bis die Lücke behoben ist.

Beschreib, was du gefunden hast, wie es sich reproduzieren lässt, in welchem Spiel, welcher Version (oder
welchem Commit) und auf welchem System, und was jemand anrichten könnte, der die Lücke ausnutzt. Es ist
ein privates Projekt ohne feste Fristen, aber Sicherheitsmeldungen haben Vorrang vor allem anderen.
Sobald die Lücke behoben ist, steht sie in den Neuerungen der Version, auf Wunsch mit deinem Namen.

## Was als Sicherheitslücke zählt

- Ein Weg, den **automatischen Updater** etwas anderes als eine offizielle Version installieren zu lassen.
  Updates sind signiert, und das Spiel lehnt alle ohne Signatur ab.
- Ein Weg, auf dem Rechner eines Spielers **Code auszuführen** oder Dateien zu lesen oder zu schreiben,
  zum Beispiel über einen Raum oder den Chat im **Mehrspieler**.
- Dass der **Google-Schlüssel**, den du im Spiel speicherst, bei jemand anderem als Google landen kann.
- Ein Installer, AppImage, .deb oder .rpm auf der Release-Seite eines Spiels, der nicht der
  veröffentlichte ist.

## Was nicht

- Fehler ohne Risiko für irgendwen (es stürzt ab, etwas sieht falsch aus, die Physik stimmt nicht):
  dafür gibt es die [Vorlagen dieses Repositorys](https://github.com/Marius-Romanus/flight-world/issues/new/choose)
  oder, wenn du spielst, die auf der Seite des Spiels.
- Probleme der Dienste, auf die die Spiele zurückgreifen (Google, OpenStreetMap, IGN/PNOA, Esri…):
  melde sie denen, die sie betreuen.
- Kopien der Spiele, die anderswo heruntergeladen wurden. Lade sie nur von der Release-Seite des
  jeweiligen Spiels herunter.
