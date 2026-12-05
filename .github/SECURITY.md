# Seguridad

**Español** · [English](#security-policy)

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

# Security policy

This repository holds the code of every game in the family (Autogiro, Planeador…); installers and
updates are published on each game's page.

**Supported versions:** only the latest release of each game, and this repository's `main` branch.
The games update themselves on launch.

**Reporting:** please don't open a public issue. Report it privately through
[Security → Report a vulnerability](https://github.com/Marius-Romanus/autogiro/security/advisories/new)
on Autogiro's page, even if it is in the shared code or affects another game, with what you found, how
to reproduce it, the game, version (or commit) and OS, and the possible impact. This is a personal
project with no fixed response times, but security reports come first.

**In scope:** the auto-updater (updates are signed and unsigned ones are rejected), code execution or
file access on a player's computer (e.g. through multiplayer rooms or chat), leaking the Google API key
stored in the game, and tampered installers on a game's releases page.

**Out of scope:** regular bugs with no security impact (use the issue templates), issues in third-party
services the games use, and copies downloaded from anywhere other than a game's releases page.
