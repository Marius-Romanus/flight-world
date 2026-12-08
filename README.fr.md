<a name="top"></a>

<p align="center">
  <img src="docs/img/portada-fr.png" alt="Flight World · Simulateurs de vol sur le monde réel" />
</p>

<p align="center">
  <a href="README.md#espanol"><b>Español</b></a> · <a href="README.md#english"><b>English</b></a> · <a href="README.pt.md"><b>Português</b></a> · <a href="README.it.md"><b>Italiano</b></a> · <b>Français</b> · <a href="README.de.md"><b>Deutsch</b></a>
</p>

Le code commun d'une famille de simulateurs de vol sur le monde réel. Tous les jeux partagent la planète
en 3D, la météo, le trafic, le multijoueur et les graphismes ; chacun ajoute ses appareils et ses
particularités, et tous se voient entre eux sur les aérodromes et en multijoueur.

<p align="center">
  <a href="https://github.com/Marius-Romanus/autogiro"><img src="docs/img/juego-autogiro-fr.png" width="49%" alt="Autogiro : 21 autogires, Windows, Mac et Linux, gratuit. Aller sur sa page pour le télécharger" /></a>
  <a href="src/families/glider"><img src="docs/img/juego-planeador-fr.png" width="49%" alt="Planeador (planeurs) : ASK 21, treuil et remorquage, thermiques. En développement" /></a>
</p>

## Envie de jouer ?

Téléchargez le jeu depuis sa page : il est gratuit, s'installe en un double clic et se met à jour tout
seul. Pour jouer, vous n'avez besoin de rien de ce qui se trouve dans ce dépôt.

Les signalements de bugs et les suggestions se font aussi sur la page de chaque jeu.

## Ce qu'il y a ici

- `src/core/` : ce qui est commun à tous les jeux (le monde, les graphismes, la météo, le réseau, le trafic et les menus).
- `src/families/<famille>/` : ce qui est propre à chaque famille d'appareils (`gyro`, `glider`, `ultralight`).
- `src/editions.ts` : les jeux qui sortent de ce code et les appareils de chacun.

Pour contribuer au code, lisez [comment contribuer](.github/CONTRIBUTING.md#francais). Les données et les
crédits des tiers (cartes, relief, météo, voix et bibliothèques) se trouvent sur la page de chaque jeu.

## Licence

Gratuit pour jouer, étudier et modifier à toute fin **non commerciale** : usage personnel, amateurs,
clubs, écoles et associations à but non lucratif. **Il est interdit de le vendre ou de s'en servir pour
gagner de l'argent** (versions modifiées comprises) sans l'autorisation de l'auteur. Si vous le partagez
ou publiez une version modifiée, elle doit porter la licence et la mention de copyright :
*Copyright (c) 2026 Mario (creativecode.es)*. Texte complet dans [LICENSE](LICENSE)
([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), en anglais). Pour un usage commercial, écrivez via
[creativecode.es](https://creativecode.es/).

<sub>Fait avec ❤️ par [Mario](https://creativecode.es/) · [☕ Offrez-moi un café](https://ko-fi.com/mario_creativecode)</sub>
