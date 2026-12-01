# Flight World

**Español** · [English](#english)

El código común de una familia de simuladores de vuelo sobre el mundo real. Todos los juegos comparten
el planeta en 3D, el tiempo, el tráfico, el multijugador y los gráficos; cada uno añade sus aparatos y
sus peculiaridades, y todos se ven entre sí en los aeródromos y en el multijugador.

| Juego | Estado | Página y descargas |
| --- | --- | --- |
| **Autogiro** | Publicado (Windows y Linux) | [Marius-Romanus/autogiro](https://github.com/Marius-Romanus/autogiro) |
| **Planeador** | En desarrollo | — |

## ¿Quieres jugar?

Descarga el juego desde su página: es gratis, se instala con un doble clic y se actualiza solo. Para
jugar no hace falta nada de lo que hay en este repositorio.

Los fallos y las sugerencias también van en la página de cada juego.

## Qué hay aquí

- `src/core/`: lo común a todos los juegos (el mundo, los gráficos, el tiempo, la red, el tráfico y los menús).
- `src/families/<familia>/`: lo propio de cada familia de aparatos (`gyro`, `glider`, `ultralight`).
- `src/editions.ts`: los juegos que salen de este código y qué aparatos trae cada uno.

Si quieres colaborar con el código, lee [cómo colaborar](.github/CONTRIBUTING.md). Los datos y los
créditos de terceros (mapas, relieve, tiempo, voces y bibliotecas) están en la página de cada juego.

## Licencia

Gratis para jugar, estudiar y modificar con cualquier fin **no comercial**: uso personal, aficionados,
clubes, escuelas y entidades sin ánimo de lucro. **No se puede vender ni usar para ganar dinero**
(tampoco las versiones modificadas) sin permiso del autor. Si lo compartes o publicas una versión
modificada, debe llevar la licencia y el aviso de copyright: *Copyright (c) 2026 Mario (creativecode.es)*.
Texto completo en [LICENSE](LICENSE) ([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)).
Para un uso comercial, escribe a través de [creativecode.es](https://creativecode.es/).

<sub>Hecho con ❤️ por [Mario](https://creativecode.es/) · [☕ Invítame a un café](https://ko-fi.com/mario_creativecode)</sub>

---

<a id="english"></a>

# Flight World (English)

The shared code of a family of flight simulators over the real world. Every game shares the 3D planet,
the weather, the traffic, the multiplayer and the graphics; each one adds its own aircraft and its own
features, and they all see each other at the airfields and in multiplayer.

| Game | Status | Page and downloads |
| --- | --- | --- |
| **Autogiro** (gyroplanes) | Released (Windows and Linux) | [Marius-Romanus/autogiro](https://github.com/Marius-Romanus/autogiro) |
| **Planeador** (gliders) | In development | — |

**Want to play?** Download the game from its page: it is free, installs with a double click and updates
itself. You need nothing from this repository to play. Bug reports and suggestions go to each game's page too.

**What is here:** `src/core/` holds what every game shares, `src/families/<family>/` what belongs to each
aircraft family (`gyro`, `glider`, `ultralight`), and `src/editions.ts` the games built from this code.
To contribute code, read [the contributing guide](.github/CONTRIBUTING.md#contributing). Third-party data
and credits are listed on each game's page.

**License:** free to play, study and modify for any **non-commercial** purpose. **You may not sell it or
use it to make money** (modified versions included) without the author's permission. Full text in
[LICENSE](LICENSE) ([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0)).
For commercial use, get in touch through [creativecode.es](https://creativecode.es/).
