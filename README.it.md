<a name="top"></a>

<p align="center">
  <img src="docs/img/portada-it.png" alt="Flight World · Simulatori di volo sul mondo reale" />
</p>

<p align="center">
  <a href="README.md#espanol"><b>Español</b></a> · <a href="README.md#english"><b>English</b></a> · <a href="README.pt.md"><b>Português</b></a> · <b>Italiano</b> · <a href="README.fr.md"><b>Français</b></a> · <a href="README.de.md"><b>Deutsch</b></a>
</p>

Il codice comune di una famiglia di simulatori di volo sul mondo reale. Tutti i giochi condividono il
pianeta in 3D, il meteo, il traffico, il multigiocatore e la grafica; ognuno aggiunge i suoi velivoli e
le sue particolarità, e tutti si vedono tra loro sugli aeroporti e nel multigiocatore.

<p align="center">
  <a href="https://github.com/Marius-Romanus/autogiro"><img src="docs/img/juego-autogiro-it.png" width="49%" alt="Autogiro: 21 autogiri, Windows, Mac e Linux, gratis. Vai alla sua pagina per scaricarlo" /></a>
  <a href="src/families/glider"><img src="docs/img/juego-planeador-it.png" width="49%" alt="Planeador (alianti): ASK 21, verricello e traino, termiche. In sviluppo" /></a>
</p>

## Vuoi giocare?

Scarica il gioco dalla sua pagina: è gratis, si installa con un doppio clic e si aggiorna da solo. Per
giocare non ti serve niente di quello che c'è in questo repository.

Anche le segnalazioni di errori e i suggerimenti vanno nella pagina di ciascun gioco.

## Cosa c'è qui

- `src/core/`: ciò che è comune a tutti i giochi (il mondo, la grafica, il meteo, la rete, il traffico e i menu).
- `src/families/<famiglia>/`: ciò che è proprio di ogni famiglia di velivoli (`gyro`, `glider`, `ultralight`).
- `src/editions.ts`: i giochi che nascono da questo codice e quali velivoli porta ciascuno.

Se vuoi collaborare al codice, leggi [come collaborare](.github/CONTRIBUTING.md#italiano). I dati e i crediti
di terzi (mappe, rilievo, meteo, voci e librerie) sono nella pagina di ciascun gioco.

## Licenza

Gratis per giocare, studiare e modificare per qualsiasi scopo **non commerciale**: uso personale,
appassionati, club, scuole ed enti senza scopo di lucro. **Non si può vendere né usare per guadagnare**
(nemmeno le versioni modificate) senza il permesso dell'autore. Se lo condividi o pubblichi una versione
modificata, deve riportare la licenza e l'avviso di copyright: *Copyright (c) 2026 Mario (creativecode.es)*.
Testo completo in [LICENSE](LICENSE) ([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), in inglese).
Per un uso commerciale, scrivi tramite [creativecode.es](https://creativecode.es/).

<sub>Fatto con ❤️ da [Mario](https://creativecode.es/) · [☕ Offrimi un caffè](https://ko-fi.com/mario_creativecode)</sub>
