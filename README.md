# Lâmina do Umbral — Fase 1 (Core Gameplay e Blockout)

RPG de ação em 3ª pessoa, no navegador, com Three.js + Vite + TypeScript modular.
Esta entrega cobre **somente a FASE 1** do roadmap: loop principal, controles,
física/colisões básicas, câmera suavizada, combate corpo a corpo base, HUD e
blockout procedural da cidade em ruínas + arena espiritual.

> **Sem pós-processamento nesta fase.** Não há texturas PBR, IBL, céu procedural,
> neblina, chuva, partículas, reflexos ou SSAO/bloom ainda — isso pertence às
> Fases 2–5. Os materiais são cores lisas (`MeshStandardMaterial`) e os FX de
> combate são formas aditivas simples.

## Rodar

```bash
cd ~/dev/ativos/umbral-blade
npm install
npm run dev          # http://localhost:5179
# produção
npm run build && npm run preview
```

Requer teclado + mouse (pointer lock). A captura de mouse só ocorre após clicar
em **Entrar na cidade** (ou pressionar Enter/Espaço).

## Controles

| Ação | Tecla |
| --- | --- |
| Mover | `W A S D` / setas |
| Correr | `Shift` (consome stamina) |
| Esquivar (i-frames + giro) | `Espaço` |
| Corte (combo de 3, com soft-lock) | Botão esquerdo |
| Talho pesado | Botão direito |
| Corte Espiritual (AoE, custa 30 de espírito) | `Q` |
| Atravessar / retornar pelo portal | `E` |
| Renascer | `R` (na tela de morte) |
| Painel de ajustes ao vivo (recolhido) | `H` |
| Travar o mouse novamente | Clique no canvas |

Combate: cada corte tem windup → janela ativa → recovery; cliques durante o golpe
entram num buffer e emendam o próximo corte (até 3). `Espaço` cancela o recovery.
O Corte Espiritual dá poise (invulnerável até a explosão). Golpes pesados e cada
3º acerto causam stagger no inimigo.

## Mobile (toque)

Detecção automática por `(pointer: coarse)` (celular/tablet). Nada muda no desktop.

- **Joystick dinâmico** na metade esquerda inferior: o anel aparece onde o dedo
  toca (anel tracejado "MOVER" indica a área quando parado). Zona morta de 14%.
- **Câmera**: arrastar com o dedo em qualquer área fora do joystick/botões.
- **Botões** (direita): `CORTE` (combo, maior), `TALHO` (pesado), `ESQUIVA`,
  `ESPÍRITO` (apaga sem espírito/em recarga), `PORTAL` (acende quando perto do
  portal) e `CORRER` (alterna corrida, à esquerda).
- **Preset de performance**: pixel ratio máx. 1,25, shadow map 1024², raio de
  sombra 17 m, sem `backdrop-filter`; materiais e luzes iguais ao desktop.
- **Câmera em retrato**: ombro reduzido em ~45% e distância +16% para o herói não
  ficar espremido; lógica de colisão idêntica.
- **HUD compacta**: vida/espírito/stamina no topo esquerdo, sem cartão de
  habilidade (o botão já mostra o estado), sem dicas de teclado; HUD e controles
  ficam ocultos enquanto o overlay inicial está aberto.
- **Retrato e paisagem**: layout se reorganiza; overlay com rolagem em telas
  curtas; `env(safe-area-inset-*)` aplicado em notch/home indicator.
- **Renascer**: botão "Renascer" na tela de morte (além da tecla R).
- Sem pointer lock no toque; taps em botões não disparam eventos de mouse
  sintéticos (evita corte fantasma). O painel lil-gui (`H`) permanece desktop-only.

## Publicar na rede interna

```bash
npm run build
npm run preview        # Vite preview em 0.0.0.0:5179 (build de produção)
```

O servidor escuta em todas as interfaces: acesse `http://<IP-da-máquina>:5179`
no celular/PC da mesma rede (ou pelo IP Tailscale, se estiver no tailnet).
`npm run dev` também aceita `--host` e serve em `0.0.0.0:5179`.

## O que a Fase 1 entrega

- **Loop** com delta time limitado (clamp 0,05 s), FPS suavizado, hitstop Curto
  em impactos e `timeScale` global.
- **Cidade em ruínas** procedural (zona `city`): rua com prédios de alturas
  variadas, janelas instanciadas (escuras / acesas / quentes), letreiros, beco
  com caçamba e caixas, postes, carros abandonados, entulho instanciado,
  barreiras, pilha de ruínas, praça com muros e o **Portal do Umbral**.
- **Dimensão Espiritual** (zona `spirit`): arena circular com anéis rúnicos no
  piso, 8 pilares (2 tombados), muralha em ruínas, obelisco central com veios
  emissivos, fragmentos flutuantes, rochas no vazio e portal de retorno.
- **Portais** com fade de teleporte, prompt contextual (`E`) e cooldown.
- **Jogador**: rig procedural articulado (corpo, braços, pernas, espada, cachecol
  com tiras animadas), locomoção com aceleração/desaceleração, esquiva giratória
  com i-frames, combo de 3 cortes, talho pesado, habilidade espiritual, dano,
  stagger, morte e respawn.
- **Inimigos**: 8 guerreiros sombrios procedurais (5 na cidade, 3 na arena) com
  IA idle → chase → windup (telegraph) → attack → recover, retorno ao spawn,
  separação entre pares, stagger, flash de dano, recuo e morte com afundamento.
- **Câmera** em 3ª pessoa sobre o ombro: órbita por mouse, follow com damping
  independente de framerate, colisão por raycast AABB (aproxima em paredes),
  enquadramento de combate, FOV elástico (corrida/combate/velocidade), zoom em
  golpes/habilidade e tremor por trauma.
- **Física**: mundo de colisão AABB + corpo circular (raio 0,42 m), passo de
  calçada (0,14 m), colisão corporal jogador↔inimigos (ignorada durante a
  esquiva), limites por zona.
- **HUD** em DOM: FPS, zona, contador de ameaças, barras de vida/espírito/stamina,
  cartão de habilidade com cooldown, prompt de portal, barras de vida dos
  inimigos projetadas, números de dano flutuantes, flash de dano, fade de
  teleporte, overlay inicial e tela de morte.
- **Painel lil-gui** (`H`): Simulação, Jogador, Câmera, Iluminação e Debug
  (pixel ratio, colisores, HUD, invulnerável, reset). Pastas recolhidas; painel
  oculto por padrão. Abrir o painel libera o mouse (sai do pointer lock).
- **Performance**: geometria reaproveitada (`UNIT_BOX`), `InstancedMesh` para
  janelas, portões, postes, pilares, muralha, entulho, raias e rochas flutuantes;
  shadow map 2048 acompanhando o jogador com frustum ortográfica de ±21 m;
  sem pós-processamento e sem transparências pesadas.

## Estrutura de pastas

```
src/
  main.ts                  bootstrap + fallback de erro
  style.css                HUD/overlay/GUI (DOM fora do canvas)
  config/
    settings.ts            parâmetros globais ajustáveis via lil-gui
    combat.ts              definições de golpes, combo e ataque inimigo
  core/
    Game.ts                orquestrador + API de debug (window.__UMBRAL__)
    Loop.ts                requestAnimationFrame + delta/FPS
    Input.ts               teclado/mouse/pointer lock/buffer de cliques
  camera/
    ThirdPersonCamera.ts   órbita, damping, colisão, FOV, zoom, shake
  physics/
    CollisionWorld.ts      AABBs, resolveCircle, raycast, debug wireframe
    CharacterMotor.ts      velocidade XZ + integração + colisão
  player/
    Player.ts              máquina de estados, recursos, combate, combo
    PlayerRig.ts           rig procedural + animação por poses
    types.ts               PlayerState / PlayerSnapshot
  combat/
    CombatSystem.ts        alvos, dano em cone/área, hitstop, câmera, HUD
    Enemy.ts               IA e estado do inimigo
    EnemyRig.ts            rig procedural do Guerreiro Sombrio
    CombatFx.ts            crescentes de corte, anéis, pilar e faíscas
    types.ts               EnemyState / EnemySnapshot
  world/
    World.ts               zonas, portais, spawns, animação de portais
    CityZone.ts            Rua das Cinzas (blockout procedural)
    SpiritZone.ts          Arena do Umbral
    Portal.ts              arco + anel + camadas aditivas
    primitives.ts          helpers de caixa/instancing
  materials/
    BlockoutMaterials.ts   paleta de materiais lisos (será substituída na Fase 2)
  lighting/
    Lighting.ts            hemisphere + direcional (sombra) + rim + luz da arena
  ui/
    Hud.ts                 HUD em DOM e overlay
    DebugGui.ts            painel lil-gui
    TouchControls.ts       joystick/botões de toque (mobile)
  fx/                      (reservado para partículas/chuva — Fase 4)
  postprocessing/          (reservado para EffectComposer — Fase 5)
  utils/math.ts            clamp, damp, ângulos, RNG determinístico
tests/
  playtest.mjs             playthrough dirigido desktop (Playwright) + telemetria
  mobile.mjs               playthrough dirigido mobile (retrato + paisagem)
  smoke.mjs                smoke test de boot
```

## Ajustes ao vivo (H)

- **Simulação**: velocidade do tempo, hitstop.
- **Jogador**: velocidades, aceleração, esquiva (impulso/duração/custo), custos e regeneração.
- **Câmera**: FOV base, distância, ombro, altura, damping, sensibilidade, FOV de corrida/combate, zoom de habilidade, tremor.
- **Iluminação**: hemisphere, direcional, rim magenta, luz da arena, raio da sombra, ligar/desligar sombras.
- **Debug**: pixel ratio máximo, mostrar colisores (wireframe), mostrar HUD, invulnerável, resetar jogador.

## Telemetria / debug

`window.__UMBRAL__` expõe:

```js
__UMBRAL__.dbg()               // estado completo (jogador, inimigos, câmera, render, FPS…)
__UMBRAL__.warp(x, z, yaw?)    // teletransporte de teste
__UMBRAL__.start()             // sai do overlay
__UMBRAL__.reset()             // respawn
__UMBRAL__.toggleGui()
__UMBRAL__.attack('light'|'heavy')
__UMBRAL__.setTimeScale(v)
```

## Teste dirigido

```bash
npm run dev &                         # porta 5179
npm test                              # desktop: Playwright (Chromium + Vulkan/RTX)
npm run test:mobile                   # mobile: emulação iPhone 390×844 + 844×390
```

O playtest desktop inicia o jogo, caminha, valida colisão contra prédio, executa
combo, talho pesado, esquiva, habilidade espiritual, atravessa o portal nos dois
sentidos, abre o painel e coleta erros de console + telemetria em
`tests/shots/*.png`.

O teste mobile usa emulação de toque (CDP `Input.dispatchTouchEvent`): valida
detecção `pointer: coarse`, preset de performance (pixel ratio 1,25 / sombra
1024), joystick (deslocamento e velocidade), arrasto de câmera, botões de corte,
talho, esquiva (i-frames), espírito, portal (classe `is-ready` + teleporte),
alternância de corrida, botões dentro da viewport em paisagem e ausência de
erros de console.

Última medição local (Chromium headless, ANGLE/Vulkan, RTX 3070, 1440×900):
**60 FPS** (limitado pelo requestAnimationFrame), ~708 draw calls, ~23,7 mil
triângulos, shadow map 2048², 3 point lights, 2 direcionais + hemisphere.
Em GPU intermediária, o custo deve ficar dominado pelo número de draw calls
(rigs procedurais modulares); a Fase 2+ pode mesclar partes estáticas por
material se necessário.

## Próximas fases (não incluídas)

- **Fase 2** — materiais PBR procedurais (Simplex/Perlin/Worley → albedo, normal,
  roughness, metalness), relevo real onde couber.
- **Fase 3** — ACESFilmic + SRGB, céu procedural, IBL via PMREM, PCFSoft, fog.
- **Fase 4** — chuva/partículas, poças reflexivas (Fresnel/Reflector), luz
  volumétrica, SSS aproximado, rasgos ciano/magenta no céu.
- **Fase 5** — EffectComposer: SSAO/N8AO, bloom seletivo, motion/FOV dinâmico,
  color grading + vinheta, SMAA/FXAA.
