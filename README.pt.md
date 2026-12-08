<a name="top"></a>

<p align="center">
  <img src="docs/img/portada-pt.png" alt="Flight World · Simuladores de voo sobre o mundo real" />
</p>

<p align="center">
  <a href="README.md#espanol"><b>Español</b></a> · <a href="README.md#english"><b>English</b></a> · <b>Português</b> · <a href="README.it.md"><b>Italiano</b></a> · <a href="README.fr.md"><b>Français</b></a> · <a href="README.de.md"><b>Deutsch</b></a>
</p>

O código comum de uma família de simuladores de voo sobre o mundo real. Todos os jogos partilham
o planeta em 3D, a meteorologia, o tráfego, o multijogador e os gráficos; cada um acrescenta os seus
aparelhos e as suas particularidades, e todos se veem uns aos outros nos aeródromos e no multijogador.

<p align="center">
  <a href="https://github.com/Marius-Romanus/autogiro"><img src="docs/img/juego-autogiro-pt.png" width="49%" alt="Autogiro: 21 autogiros, Windows, Mac e Linux, grátis. Ir à sua página para o descarregar" /></a>
  <a href="src/families/glider"><img src="docs/img/juego-planeador-pt.png" width="49%" alt="Planeador (planadores): ASK 21, guincho e reboque, térmicas. Em desenvolvimento" /></a>
</p>

## Queres jogar?

Descarrega o jogo na sua página: é grátis, instala-se com um duplo clique e atualiza-se sozinho. Para
jogar não precisas de nada do que está neste repositório.

As falhas e as sugestões também vão para a página de cada jogo.

## O que há aqui

- `src/core/`: o que é comum a todos os jogos (o mundo, os gráficos, a meteorologia, a rede, o tráfego e os menus).
- `src/families/<família>/`: o que é próprio de cada família de aparelhos (`gyro`, `glider`, `ultralight`).
- `src/editions.ts`: os jogos que saem deste código e que aparelhos traz cada um.

Se quiseres colaborar com o código, lê [como colaborar](.github/CONTRIBUTING.md#portugues). Os dados e os
créditos de terceiros (mapas, relevo, meteorologia, vozes e bibliotecas) estão na página de cada jogo.

## Licença

Grátis para jogar, estudar e modificar para qualquer fim **não comercial**: uso pessoal, amadores,
clubes, escolas e entidades sem fins lucrativos. **Não se pode vender nem usar para ganhar dinheiro**
(nem as versões modificadas) sem autorização do autor. Se o partilhares ou publicares uma versão
modificada, tem de levar a licença e o aviso de copyright: *Copyright (c) 2026 Mario (creativecode.es)*.
Texto completo em [LICENSE](LICENSE) ([PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0), em inglês).
Para um uso comercial, escreve através de [creativecode.es](https://creativecode.es/).

<sub>Feito com ❤️ por [Mario](https://creativecode.es/) · [☕ Paga-me um café](https://ko-fi.com/mario_creativecode)</sub>
