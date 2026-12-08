<a name="top"></a>

<p align="center">
  <img src="docs/img/portada-de.png" alt="Flight World · Flugsimulatoren über der echten Welt" />
</p>

<p align="center">
  <a href="README.md#espanol"><b>Español</b></a> · <a href="README.md#english"><b>English</b></a> · <a href="README.pt.md"><b>Português</b></a> · <a href="README.it.md"><b>Italiano</b></a> · <a href="README.fr.md"><b>Français</b></a> · <b>Deutsch</b>
</p>

Der gemeinsame Code einer Familie von Flugsimulatoren über der echten Welt. Alle Spiele teilen sich den
Planeten in 3D, das Wetter, den Verkehr, den Mehrspielermodus und die Grafik; jedes bringt seine eigenen
Luftfahrzeuge und Besonderheiten mit, und alle sehen sich gegenseitig auf den Flugplätzen und im
Mehrspielermodus.

<p align="center">
  <a href="https://github.com/Marius-Romanus/autogiro"><img src="docs/img/juego-autogiro-de.png" width="49%" alt="Autogiro (Tragschrauber): 21 Tragschrauber, Windows, Mac und Linux, kostenlos. Zur Seite des Spiels, um es herunterzuladen" /></a>
  <a href="src/families/glider"><img src="docs/img/juego-planeador-de.png" width="49%" alt="Planeador (Segelflugzeuge): ASK 21, Winde und F-Schlepp, Thermik. In Entwicklung" /></a>
</p>

## Willst du spielen?

Lade das Spiel von seiner Seite herunter: Es ist kostenlos, wird mit einem Doppelklick installiert und
aktualisiert sich selbst. Zum Spielen brauchst du nichts aus diesem Repository.

Fehlermeldungen und Vorschläge gehören ebenfalls auf die Seite des jeweiligen Spiels.

## Was hier liegt

- `src/core/`: was alle Spiele gemeinsam haben (die Welt, die Grafik, das Wetter, das Netzwerk, der Verkehr und die Menüs).
- `src/families/<familie>/`: was zu jeder Luftfahrzeugfamilie gehört (`gyro`, `glider`, `ultralight`).
- `src/editions.ts`: die Spiele, die aus diesem Code entstehen, und welche Luftfahrzeuge jedes mitbringt.

Wenn du am Code mitarbeiten willst, lies [wie man mitmacht](.github/CONTRIBUTING.md#deutsch). Die Daten und
Credits Dritter (Karten, Gelände, Wetter, Stimmen und Bibliotheken) stehen auf der Seite des jeweiligen Spiels.

## Lizenz

Kostenlos zum Spielen, Studieren und Verändern für jeden **nicht kommerziellen** Zweck: privater
Gebrauch, Hobbypiloten, Vereine, Schulen und gemeinnützige Organisationen. **Es darf nicht verkauft oder
zum Geldverdienen genutzt werden** (auch keine veränderten Versionen), ohne Erlaubnis des Autors. Wenn
du es weitergibst oder eine veränderte Version veröffentlichst, müssen die Lizenz und der
Copyright-Hinweis dabei sein: *Copyright (c) 2026 Mario (creativecode.es)*. Volltext in [LICENSE](LICENSE)
([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), auf Englisch). Für eine kommerzielle Nutzung schreib über
[creativecode.es](https://creativecode.es/).

<sub>Mit ❤️ gemacht von [Mario](https://creativecode.es/) · [☕ Spendier mir einen Kaffee](https://ko-fi.com/mario_creativecode)</sub>
