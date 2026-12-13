# SkillMatch Web

Quem está procurando a primeira vaga em front-end costuma ler dezenas de anúncios sem saber, de forma objetiva, **quais vagas combinam com o que já sabe** e **o que estudar a seguir**. O **SkillMatch Web** compara o perfil do candidato com vagas de front-end júnior e estágio, calcula a compatibilidade percentual de cada uma, aponta a melhor vaga e recomenda as habilidades que mais aparecem entre os requisitos que faltam.

Tudo roda no navegador: sem cadastro, sem servidor e sem enviar dados a terceiros.

| | |
|---|---|
| **Demonstração ao vivo** | https://lucasdacosta04.github.io/skillmatch-web/ |
| **Quadro Kanban (Trello)** | `[Inserir link público do Trello aqui]` |
| **Vídeo de apresentação** | `[Inserir link do vídeo no Google Drive/YouTube aqui]` |
| **Documento de arquitetura** | [`docs/arquitetura.md`](docs/arquitetura.md) |

---

## Funcionalidades

- **Motor de compatibilidade orientado a objetos**
  - Classe base `Vaga`: percentual = requisitos atendidos ÷ total de requisitos.
  - Subclasse `VagaFrontEnd extends Vaga`: sobrescreve o cálculo e dá **peso 2** à stack principal da vaga.
  - Normalização de habilidades (`trim` + `lowercase` + sem duplicatas): "JavaScript " e "javascript" contam como a mesma habilidade.
- **Classificação por faixa:** Alta (80–100%), Média (50–79%) e Baixa (0–49%), sempre indicada em texto e não só por cor.
- **Melhor vaga com desempate:** em caso de empate no percentual, vence a vaga cuja experiência mínima o candidato atende e, depois, a de exigência mais próxima do tempo de experiência dele.
- **Recomendação de estudo:** as 3 habilidades faltantes mais frequentes entre as vagas exibidas.
- **Contador de análises da sessão,** implementado com *closure*.
- **Carregamento via `fetch`** de `assets/data/vagas.json`, com os estados **carregando** (skeleton), **vazio** e **erro** (com "Tentar novamente"). A estrutura do JSON é validada antes de criar as vagas.
- **Persistência em `localStorage`** do perfil e do tema. A primeira visita (`null`) e dados corrompidos são tratados sem quebrar a aplicação.
- **Filtro e ordenação:** por modalidade (remoto, híbrido, presencial) e por compatibilidade ou maior salário, sem novo `fetch`.
- **Navegação por abas acessível (Perfil/Vagas):** segue o padrão WAI-ARIA Tabs, com setas e Home/End. Uma análise válida leva à aba Vagas e "Limpar meus dados" volta para Perfil.
- **Tema claro/escuro:** persistido. Sem escolha salva, segue a preferência do sistema.
- **Acessibilidade e SEO:**
  - HTML semântico com landmarks e um único `h1`;
  - `label` em todos os campos;
  - erros com `aria-invalid` e `role="alert"`;
  - regiões `aria-live`;
  - foco visível e link "Pular para o conteúdo";
  - `meta description` e Open Graph.
- **Responsivo mobile-first:** layout 100% Flexbox (sem CSS Grid), alvos de toque de no mínimo 44 px e ação principal na zona do polegar no celular.

## Tecnologias e técnicas

| Camada | Uso |
|---|---|
| **HTML5 semântico** | `header`, `nav`, `main`, `section`, `article`, `footer`, formulário com `novalidate` e validação via JS |
| **CSS3** | Flexbox, variáveis CSS para os temas, `clamp()`, media queries mobile-first, `:focus-visible`, `prefers-reduced-motion` e `prefers-color-scheme` |
| **JavaScript ES6+** | ES Modules nativos, classes e herança, `map`/`filter`/`reduce`/`find`, callbacks, closures, `async/await`, `Intl.NumberFormat` |
| **Testes** | `node --test` com `node:assert/strict` (módulos nativos do Node.js, sem `package.json` nem dependências) |

Fica de fora, por decisão de projeto: frameworks (React, Vue, Angular), TypeScript, bundlers (Vite, Webpack), npm e CSS Grid.

## Estrutura de pastas

```
skillmatch-web/
├── index.html                  # Página única: estrutura semântica, SEO e CSP
├── assets/
│   ├── data/vagas.json         # Catálogo de vagas (fonte do fetch)
│   ├── img/logo.svg            # Logotipo vetorial
│   ├── scripts/
│   │   ├── motor.js            # Regras de negócio puras: Vaga, VagaFrontEnd, cálculo, desempate, recomendação
│   │   ├── dados.js            # fetch + validação do JSON e persistência segura no localStorage
│   │   ├── ui.js               # Renderização no DOM (createElement/textContent)
│   │   ├── main.js             # Orquestração: eventos, estados, abas e fluxo da aplicação
│   │   └── tema-inicial.js     # Aplica o tema antes da primeira pintura (sem flash)
│   └── styles/index.style.css  # Estilos mobile-first com Flexbox e temas
├── docs/arquitetura.md         # Requisitos, regras de negócio, contratos e estratégia de testes
└── tests/
    ├── motor.test.mjs          # Testes do motor (cálculo, herança, desempate, closure...)
    └── dados.test.mjs          # Testes de fetch, validação e localStorage
```

## Fluxo de dados

```mermaid
flowchart LR
    LS[(localStorage)] -->|perfil e tema| M[main.js]
    J[vagas.json] -->|fetch + validação| D[dados.js]
    D -->|Vaga / VagaFrontEnd| M
    F[Formulário] -->|submit| M
    M -->|validarPerfil| D
    M -->|analisarVagas| MO[motor.js]
    MO -->|resultados ordenados| M
    M -->|estados, cards e resumo| U[ui.js]
    M -->|salvarPerfil / salvarTema| LS
```

1. Ao abrir a página, `main.js` aplica o tema, restaura o perfil salvo e mostra o estado **carregando**.
2. `dados.js` busca `vagas.json`, confere `response.ok` e a estrutura do JSON, descarta itens inválidos e instancia `Vaga`/`VagaFrontEnd`.
3. No envio do formulário, o perfil é validado e salvo, e `motor.js` calcula, classifica e ordena as vagas.
4. `ui.js` renderiza os cards, a melhor vaga, a recomendação de estudo e o contador da sessão.

## Como executar localmente

Por usar **ES Modules** e `fetch`, o projeto **não funciona abrindo o `index.html` direto** (`file://`): o navegador bloqueia os módulos e a requisição. Use um servidor HTTP local.

**Opção 1: VS Code + Live Server**
1. Instale a extensão **Live Server**.
2. Clique com o botão direito em `index.html` e escolha **Open with Live Server**.

**Opção 2: servidor HTTP local**
```bash
# na raiz do projeto
python -m http.server 8000
# acesse http://localhost:8000
```

### Testes unitários

Requer **Node.js 22 ou superior**. Não há dependências para instalar.

```bash
node --test
```

A suíte cobre o caminho feliz, casos de borda, herança, desempate, recomendação, callback e closure, além de controles de segurança (JSON malformado, falha de rede, `localStorage` corrompido ou indisponível, campos sensíveis descartados e entradas com marcação HTML).

## Privacidade e segurança

- **Minimização de dados (LGPD):**
  - O `localStorage` guarda só o perfil não sensível (apelido, área, experiência em meses e habilidades) e a preferência de tema.
  - O perfil é gravado e lido por lista branca de campos: qualquer outro, como `token`, `senha`, `email` ou `cpf`, é descartado.
  - O formulário não pede dados pessoais sensíveis, e o botão **"Limpar meus dados"** apaga o perfil salvo.
- **Sem rastreamento:** nenhum analytics, cookie de terceiros ou requisição externa. Os dados nunca saem do navegador.
- **Proteção contra XSS:** todo conteúdo dinâmico (entrada do usuário e `vagas.json`) é inserido com `createElement` e `textContent`. `innerHTML` não é usado, e uma Content Security Policy bloqueia scripts e estilos inline.
- **Tratamento defensivo:** `JSON.parse` e o acesso ao `localStorage` ficam em `try/catch`. O `fetch` valida `response.ok` e a estrutura do JSON. As mensagens de erro ao usuário são genéricas, sem detalhes técnicos.

## Fluxo de versionamento

| Branch | Papel |
|---|---|
| `main` | Versão estável, publicada no GitHub Pages |
| `develop` | Integração das funcionalidades concluídas |
| `feature/*` | Uma branch por funcionalidade (ex.: `feature/motor`, `feature/dados`, `feature/ui`), criada a partir de `develop` |

Cada funcionalidade é desenvolvida numa `feature/*`, integrada em `develop` com os testes passando e levada para `main` nas entregas. Os commits seguem o padrão **Conventional Commits** (`feat`, `fix`, `docs`, `test`...).

## Melhorias futuras

- Integração com uma API real de vagas.
- Exportação do relatório de compatibilidade em PDF.
- Histórico de análises com comparação da evolução ao longo do tempo.
- Mover o filtro e a ordenação por salário para `motor.js`, com testes unitários próprios.
- Testes end-to-end automatizados no navegador.

## Autor

Desenvolvido por **Lucas da Costa**: [github.com/LucasdaCosta04](https://github.com/LucasdaCosta04)
