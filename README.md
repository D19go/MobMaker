# MobMaker

**Forja de Personagens**: editor 3D que roda no navegador (HTML único, Three.js r128) e vira app Android (APK) pelo GitHub Actions.

Dois modos no mesmo editor:

- **Personagem**: monta humanoides, animais e criaturas folclóricas por peças e encaixes, com sliders de proporção, estilo gráfico PS2, editor de keyframes, importação de corpo GLB com esqueleto e exportação em PNG, GLB e JSON.
- **Criador Livre**: monta monstros com quantas peças quiser (cabeças, braços, tentáculos, asas, olhos, formas básicas e GLBs próprios), sem regras de anatomia. Mover, girar e escalar com gizmo ou campos numéricos, hierarquia opcional, duplicar, espelhar, agrupar, desfazer e refazer, projetos salvos e exportação em GLB, PNG e JSON.
  - **Catálogo**: todas as opções do criador de personagem (cabeças, troncos, braços, pernas, mãos, pés, cabelo, roupas, armaduras, asas, caudas, armas…) viram peças soltas; as bases (Humano, Lupino, Orc…) entram como grupos de peças independentes.
  - **Escultura orgânica**: volumes (elipsoide, cápsula afilada, caixa arredondada) que somam ou subtraem com união suave, espelho em X, ruído e alças no palco. A malha é refeita ao editar (surface nets sobre campo de distância, normais suaves).
  - **Malha editável para qualquer peça**: formas básicas, peças prontas, opções do catálogo e GLBs próprios podem ser convertidos em escultura (botão em Propriedades e na aba Escultura, ou a opção "Adicionar já como malha editável" em Peças e Catálogo). A peça vira um volume de distâncias (`vol`) dentro do mesmo motor de escultura, então soma, subtração, espelho, escala, tentáculos e ruído valem para ela. Só a instância escolhida muda; o item da biblioteca e as outras cópias continuam originais, e Desfazer devolve a peça. Limites: resolução finita (cantos muito vivos ficam levemente arredondados, superfície cerca de 1% maior) e as cores de partes diferentes viram uma só (a dominante).
  - **Pontos da malha convertida**: o painel do volume "Malha convertida" mostra a quantidade de pontos atual e permite escolher 24, 36 ou 48 (no maior eixo) com "Aplicar pontos". A superfície passa a usar a mesma grade. Reduzir deixa a peça mais leve e perde detalhe; aumentar não recupera o detalhe perdido na conversão, só deixa a grade mais fina.
  - **Exportar FBX**: o Criador Livre tem o botão "Modelo 3D (FBX)" ao lado do GLB. Gera um FBX ASCII 7.4 com a hierarquia das peças, posição, rotação, escala e cor. Unidades em metros (100 cm por unidade) e eixo Y para cima. Sem animação nem pesos: o FBX traz a malha e a estrutura, não o personagem riggado.
  - **Peças presas a juntas**: no Criador Livre, a propriedade "Prender à junta do personagem" faz a peça seguir uma junta do personagem (quadril, coluna, braços, pernas…) nas poses e animações. A posição da peça passa a ser relativa à junta, e "Dentro de" fica bloqueado. O personagem aparece no Criador Livre enquanto houver peça presa. Limite: só as juntas do personagem da Forja; um GLB importado usa os próprios ossos e não recebe peças presas.
  - **Ligações entre pontos**: em volumes e pontos de cadeia (ex.: base de um tentáculo), o painel "Ligações" permite **Juntar** (o ponto segue o destino mantendo a distância atual) ou **Travar** (o ponto é levado ao destino e fica preso nele). **Mesclar** (função própria) junta dois pontos de cadeia num só: o destino fica no lugar dele, o ponto de origem some e as ligações dele passam para o destino. Recusado quando a cadeia ficaria abaixo do mínimo, quando os dois pontos já seguem outros pontos ou quando é um volume. Mover o destino move o filho; mover o filho atualiza a distância guardada. Cada ponto tem no máximo um pai, sem ciclos. Vale para peças convertidas em malha editável, catálogo incluído.
  - **Aba Visual**: estilo Moderno/PS2 e resolução interna do PS2 também dentro do Criador Livre (mesma configuração do modo Personagem; só muda a aparência, não a geometria do projeto).

### Configurações, importação e exportação

- **Configurações** (botão no topo): rotação de tela no Android (automática, sempre retrato ou sempre paisagem, sempre nos dois sentidos), tamanho da fonte de 80% a 180% (APK e .exe; o texto quebra em palavras inteiras e botões, abas e painéis crescem com ele) e o que fazer ao exportar (perguntar, compartilhar ou baixar). Tudo fica salvo no aparelho.
- **Importar**: o tipo é reconhecido pelo conteúdo. Aceita `.glb` (corpo com esqueleto no modo Personagem; peça no Criador Livre), JSON de personagem, JSON de criatura (`.criatura.json`) e JSON de clipe de animação. Um arquivo de outro modo troca o modo sozinho. PNG, `.gltf` em texto e `.zip` não são lidos e a mensagem diz isso.
- **Exportar**: todo botão de exportação (PNG, GLB, JSON, vídeo) pode **Compartilhar** (folha do Android) ou **Baixar no dispositivo** com seletor de pasta e nome: no Android pelo seletor de documentos do sistema (SAF, via plugin `ForjaNative`), no Windows pela caixa Salvar como do Electron, no navegador por `showSaveFilePicker` quando existe.
- **Editar** (antes "Dimensionar"): escolha qualquer parte que existe no personagem e ajuste tamanho (proporcional e por eixo), comprimento, rotação X/Y/Z em torno da articulação e cor, só naquela parte. O crescimento parte da articulação com o corpo, sem deslocar a peça.

## Windows (.exe)

O workflow `Windows EXE` gera dois arquivos com Electron: `Forja-de-Personagens-Portatil.exe` (abre direto, sem instalar) e `Forja-de-Personagens-Instalador.exe`. Baixe em Actions → última execução → Artifacts → `Forja-de-Personagens-Windows` (vem em .zip), ou na página de Releases ao criar uma tag `v*`. Os executáveis não são assinados, então o Windows SmartScreen pode avisar na primeira abertura (Mais informações → Executar assim mesmo). Para rodar localmente: `npm install`, `npm run build:html`, `npm run prepare:web`, `npm run desktop`.

## Baixar o APK

1. Aba **Actions** → execução mais recente de **Android APK** que esteja verde.
2. Em **Artifacts**, baixe `Forja-de-Personagens-APK-debug` (zip com o `.apk`).
3. No celular, permita instalar apps de fontes desconhecidas e abra o `.apk`.

O APK de teste (debug) é assinado com uma chave de depuração e instala direto. Para um APK de lançamento assinado por você, veja "Assinatura" abaixo. Ao criar uma tag `v*` (por exemplo `v1.0.0`), o APK vai para a página de **Releases**.

No app instalado, o Three.js vai dentro do APK (funciona sem internet). As fontes do Google continuam vindo da rede quando há conexão; sem ela, entra a fonte padrão do sistema. Os botões de exportar (PNG, GLB, JSON, vídeo) gravam o arquivo no cache do app e abrem a folha de **compartilhar** do Android, de onde você escolhe Salvar em Arquivos, Drive etc.

## Como o projeto é organizado

```
src/                 código-fonte: free.js (núcleo do Criador Livre), sculpt.js (escultura orgânica e malha convertida), free-ui.js, free-extra-ui.js (catálogo e escultura), settings*.js (configurações), import-ui.js (importação unificada), keys.js, rig.js e o HTML base 2.0
build/               patches em Python aplicados em cadeia: PS2 → animação → corpo GLB → Criador Livre → configurações → importação
android-native/      plugin Capacitor ForjaNative (rotação e salvar com SAF) e MainActivity, copiados pelo CI
electron/            app do Windows: main.js, preload.js e save.js (caixa Salvar como)
scripts/             build-html.sh, prepare-web.js (pasta www do APK), native-shim.js (ponte Android) e android-patch.sh
test/                testes (node --test) com Three.js e DOM simulados
.github/workflows/   CI/CD do APK
```

O HTML final nasce de `src/Forja-2.0-original.html` + patches; ele não é versionado (fica em `dist/`).

## Rodar localmente

Requisitos: Node 18+ e Python 3.

```bash
npm install          # Capacitor, plugins e three@0.128.0
npm test             # gera os HTML e roda todos os testes
npm run prepare:web  # monta www/ (precisa do build:html antes)
```

Abrir no navegador: `dist/Forja-de-Personagens-Criador-Livre.html` depois de `npm run build:html`.

## CI/CD (`.github/workflows/android-apk.yml`)

| Quando | O que roda |
| --- | --- |
| push em `main`, pull request, execução manual | testes → APK debug (artifact por 30 dias) |
| tag `v*` | o mesmo, mais o APK assinado (se houver keystore) anexado à Release |

Etapas do job de APK: Android SDK do runner, `npm install`, geração do HTML, `www/` com Three.js local, `cap add android` e `cap sync`, versão = número da execução (`versionCode`), `gradlew assembleDebug`.

### Assinatura (APK de lançamento)

Crie uma keystore uma vez e guarde-a com segurança (quem perde a chave não consegue mais atualizar o app já instalado):

```bash
keytool -genkeypair -v -keystore forja.jks -alias forja -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 forja.jks   # copie a saída
```

Em **Settings → Secrets and variables → Actions**, cadastre:

- `ANDROID_KEYSTORE_BASE64`: a saída do `base64`
- `ANDROID_KEYSTORE_PASSWORD`: senha da keystore
- `ANDROID_KEY_ALIAS`: `forja` (ou o alias escolhido)
- `ANDROID_KEY_PASSWORD`: senha da chave

Com os quatro segredos, o workflow também compila, alinha (`zipalign`) e assina (`apksigner`) o APK de lançamento. Sem eles, esse passo é ignorado.

## Limites conhecidos

- O estilo e o gizmo foram testados com Three.js simulado, não em dispositivo real. Teste o APK num celular antes de distribuir.
- Ligações entre pontos não incluem rotação: um tentáculo preso ao corpo acompanha em translação (a forma se preserva), mas não gira junto quando o corpo gira. Peças do Criador Livre que ainda não foram convertidas em malha não recebem ligações de ponto; use a hierarquia ("Dentro de") para elas.
- Salvar no dispositivo no Android: o seletor escolhe o destino e só depois os bytes são gravados; se nada for escrito, o app mostra erro em vez de "Salvo". Não testado em aparelho real nesta rodada.
- Não há edição de vértice a vértice: a malha editável é um volume de distâncias (resolução limitada) que se esculpe com os volumes da escultura, não uma malha de triângulos original. Pinceladas de inflar/alisar na superfície e seleção múltipla ainda não existem.
- Rotação da tela, seletor de pasta do Android (SAF) e a caixa Salvar como do Windows foram escritos e testados com simulações; só o CI compila o plugin Java, e a verificação real é num aparelho e num Windows.
- GLBs com esqueleto entram no Criador Livre como malha estática na pose de repouso.
