# SkillMatch Web — Documento de Arquitetura

> Versão 1.0 · Fase 0 (modelagem). Este documento é o contrato de referência para todas as etapas de implementação. Qualquer mudança de regra deve ser feita aqui primeiro.

---

## 1. Visão geral

SkillMatch Web é uma **Single Page Application estática** que compara o perfil de um candidato com vagas de front-end júnior e calcula a compatibilidade percentual de cada vaga. A partir das habilidades faltantes, o sistema também recomenda o que estudar. Tudo roda no navegador: não há servidor de aplicação nem banco de dados, e a persistência é apenas local (`localStorage`).

### 1.1 Escopo

- HTML5 semântico, CSS3 e JavaScript puro com **ES Modules** nativos (`<script type="module">`).
- Layout feito **apenas com Flexbox**.
- Dados de vagas em arquivo estático (`assets/data/vagas.json`), carregados via `fetch`.
- Persistência do perfil e do tema em `localStorage`.
- Interface responsiva (mobile-first), acessível (WCAG 2.1 AA) e com SEO on-page.
- Testes unitários com o executor nativo do Node.js (`node --test`).
- Deploy estático no GitHub Pages (bônus).

### 1.2 Fora do escopo (proibido)

| Categoria | Proibido |
|---|---|
| Frameworks/linguagens | React, Vue, Angular, Svelte, jQuery, TypeScript |
| Build/pacotes | npm, `package.json`, `node_modules`, Vite, Webpack, Parcel, Babel |
| CSS | **CSS Grid** (`display: grid`), Tailwind, Bootstrap, pré-processadores (Sass/Less) |
| Backend/dados | Servidor próprio, banco de dados, APIs externas, autenticação |
| Testes | Jest, Vitest, Mocha ou qualquer pacote de terceiros |
| Dados pessoais | Senha, token, CPF, e-mail, telefone ou endereço |

---

## 2. Requisitos Funcionais

| ID | Requisito |
|---|---|
| RF01 | Exibir um formulário de perfil com os campos nome/apelido, área de atuação, tempo de experiência (meses) e habilidades. |
| RF02 | Aceitar as habilidades como texto separado por vírgulas e convertê-las em lista normalizada (RN01). |
| RF03 | Validar o formulário antes da análise e mostrar mensagens de erro por campo, acessíveis (`aria-invalid`, `aria-describedby`). |
| RF04 | Carregar as vagas de `assets/data/vagas.json` via `fetch` e validar a estrutura recebida. |
| RF05 | Calcular a compatibilidade percentual entre o perfil e cada vaga (RN02, RN05). |
| RF06 | Classificar cada vaga nas faixas Alta, Média ou Baixa (RN03). |
| RF07 | Ordenar os resultados por compatibilidade decrescente, aplicando o critério de desempate (RN04). |
| RF08 | Renderizar cada vaga como card com título, empresa, modalidade, salário, percentual, faixa, habilidades atendidas e habilidades faltantes. |
| RF09 | Gerar uma recomendação de estudo a partir das habilidades faltantes mais frequentes (RN07). |
| RF10 | Salvar o perfil no `localStorage` após uma análise válida (contrato na seção 8.2). |
| RF11 | Restaurar o perfil salvo ao abrir a página e preencher o formulário. |
| RF12 | Permitir limpar o perfil salvo (remove a chave do `localStorage` e reinicia o formulário). |
| RF13 | Exibir o número de análises feitas na sessão atual, controlado por closure (RN06). |
| RF14 | Tratar explicitamente os 4 estados da lista de vagas: carregando, vazio, erro (com "Tentar novamente") e sucesso. |
| RF15 | Ser navegável só por teclado, com foco visível, e ter SEO on-page (`title`, `meta description`, `lang="pt-BR"`, headings hierárquicos, Open Graph básico). |

### 2.1 Bônus

| ID | Requisito |
|---|---|
| RB01 | Alternar entre tema claro e escuro, persistido no `localStorage` (chave `skillmatch:tema`). Na primeira visita, segue `prefers-color-scheme`. |
| RB02 | Filtrar vagas por modalidade (`remoto`, `hibrido`, `presencial`, `todas`) e ordenar por compatibilidade (padrão) ou por salário (decrescente, pelo `salario.max`). |
| RB03 | Publicar no GitHub Pages usando apenas caminhos relativos (`./`). |

---

## 3. Regras de Negócio

### RN01 — Normalização de habilidades
Toda habilidade (do candidato ou da vaga) é normalizada antes de qualquer comparação:
1. `trim()` remove espaços nas pontas;
2. `toLowerCase()` iguala maiúsculas e minúsculas;
3. itens vazios são descartados;
4. duplicatas são removidas (`new Set`).

Exemplo: `"  JavaScript , html,HTML , "` → `["javascript", "html"]`.
Objetivo: evitar falso negativo, como `"JavaScript"` ≠ `"javascript "`.

### RN02 — Fórmula de compatibilidade (classe base `Vaga`)
```
atendidos  = requisitos da vaga presentes nas habilidades do candidato
percentual = Math.round((atendidos.length / this.requisitos.length) * 100)
```
- O resultado é sempre um inteiro entre 0 e 100.
- Vaga com `requisitos` vazio → `0` (protege contra divisão por zero).
- Candidato sem habilidades → `0`.

### RN03 — Faixas de classificação
Aplicadas sobre o percentual inteiro:

| Faixa | Intervalo |
|---|---|
| Alta | 80 – 100 |
| Média | 50 – 79 |
| Baixa | 0 – 49 |

### RN04 — Ordenação e desempate
Os resultados são ordenados pelos critérios abaixo, nesta ordem:
1. **Percentual** decrescente.
2. **Atende à experiência mínima**: vagas com `experienciaCandidatoMeses >= vaga.experienciaMinimaMeses` vêm primeiro.
3. **Proximidade da experiência**: menor `|experienciaCandidatoMeses − vaga.experienciaMinimaMeses|` vem primeiro.
4. **Ordem original do JSON** (`Array.prototype.sort` é estável).

### RN05 — Herança justificada (`Vaga` → `VagaFrontEnd`)
- **`Vaga`** (classe base): atributos `id`, `titulo`, `empresa`, `modalidade`, `localizacao`, `salario`, `experienciaMinimaMeses`, `requisitos`. Método `calcularCompatibilidade(habilidades)`, que aplica a RN02 usando `this.requisitos`.
- **`VagaFrontEnd extends Vaga`**: acrescenta o atributo `stackPrincipal` (ex.: `"javascript"`) e **sobrescreve** `calcularCompatibilidade` com peso ponderado:
  - o requisito igual a `stackPrincipal` tem **peso 2**; os demais têm peso 1;
  - `percentual = Math.round((soma dos pesos atendidos / soma dos pesos totais) * 100)`.
- **Justificativa:** uma vaga de front-end depende mais da sua stack principal do que de habilidades periféricas. A subclasse reaproveita os atributos e a validação da base e altera apenas o cálculo (polimorfismo). O motor chama `vaga.calcularCompatibilidade()` sem saber de qual classe é a instância.
- **Invariante:** `stackPrincipal` precisa estar em `requisitos` (já normalizado). Se não estiver, `dados.js` rejeita o item (seção 9.4).

Exemplo: requisitos `["javascript","html","css","git"]`, stack `javascript`, candidato com `["javascript","html"]` → pesos atendidos 3 de 5 → **60%**. Pela classe base, seriam 2 de 4 → 50%.

### RN06 — Programação funcional obrigatória
- O código usa pelo menos **3 métodos de array** entre `map`, `filter`, `reduce` e `find`:
  - `map`: normalizar habilidades e transformar vagas em resultados;
  - `filter`: separar requisitos atendidos e faltantes e filtrar por modalidade;
  - `reduce`: contar a frequência das habilidades faltantes (RN07) e somar pesos (RN05);
  - `find`: localizar uma vaga por `id`.
- **Callback:** a função de comparação passada ao `sort` (RN04) e os handlers de eventos.
- **Closure:** `criarContadorAnalises()` em `motor.js` retorna `{ incrementar, obter }`, que encapsulam um contador privado. O contador vive só na sessão: **não é persistido** e volta a zero ao recarregar a página.

### RN07 — Recomendação de estudo
1. Juntar as habilidades faltantes de **todas** as vagas analisadas (após o filtro de modalidade ativo).
2. Contar a frequência de cada uma com `reduce`.
3. Ordenar por frequência decrescente; em caso de empate, por ordem alfabética (`localeCompare` com `pt-BR`).
4. Exibir as **3 primeiras** com o número de vagas que as pedem (ex.: "TypeScript — pedida em 4 vagas").
5. Se não faltar nenhuma habilidade, exibir uma mensagem de parabéns (sem recomendação).

### RN08 — Validação do perfil
| Campo | Regra |
|---|---|
| `nome` | Obrigatório; 2 a 60 caracteres após `trim`; usado só para saudação. |
| `area` | Obrigatório; enum `front-end`, `back-end`, `full-stack`, `outra`. |
| `experienciaMeses` | Obrigatório; inteiro entre 0 e 600. |
| `habilidades` | Pelo menos 1 e no máximo 30 itens após a RN01; cada item com até 40 caracteres. |

Com o perfil inválido, a análise não roda, nada é salvo e o foco vai para o primeiro campo com erro.

---

## 4. Casos de Uso

### UC01 — Analisar compatibilidade (principal)
**Ator:** candidato.
1. O candidato preenche o formulário e aciona "Analisar".
2. O sistema valida o perfil (RN08) e normaliza as habilidades (RN01).
3. O sistema usa as vagas já carregadas (UC02).
4. O motor calcula, classifica e ordena (RN02–RN05).
5. A UI renderiza os cards e a recomendação (RN07), e o contador da sessão é incrementado.
6. O perfil é salvo no `localStorage` (RF10).

**Alternativos**
- **A1 — Perfil salvo:** ao abrir a página, o formulário vem preenchido (RF11) e o candidato só aciona "Analisar".
- **A2 — Filtro/ordenação (bônus):** quando o filtro ou a ordenação muda, a lista é recalculada sem novo `fetch`.
- **A3 — Limpar perfil:** remove a chave `skillmatch:perfil` e reinicia o formulário e os resultados.

**Exceções**
- **E1 — Formulário inválido:** exibe erros por campo e não calcula nem salva.
- **E2 — Primeira visita (sem `localStorage`):** `getItem` retorna `null` → o formulário fica vazio, sem erro e sem log.
- **E3 — `localStorage` corrompido ou indisponível:** `JSON.parse` falha ou o schema é inválido → a chave é descartada e o formulário fica vazio. Se o storage estiver bloqueado (modo privado ou cota excedida), o app funciona sem persistir.
- **E4 — Falha de rede no `fetch`:** estado de erro com a mensagem "Não foi possível carregar as vagas." e o botão "Tentar novamente".
- **E5 — Resposta inválida (`!response.ok` ou JSON fora do contrato):** mesmo tratamento do E4.
- **E6 — Lista de vagas vazia** (no JSON ou após o filtro): estado vazio orientativo ("Nenhuma vaga para este filtro." + ação para limpar o filtro).

### UC02 — Carregar vagas
Executado no carregamento da página: mostra o estado **carregando** (skeleton), depois `fetch` → validação → instanciação de `Vaga`/`VagaFrontEnd`. Em caso de falha, vale E4/E5; com lista vazia, E6.

### UC03 — Alternar tema (bônus)
O candidato aciona o botão de tema: o atributo `data-tema` do `<html>` muda e a preferência é salva em `skillmatch:tema`. Na próxima visita, o tema salvo é aplicado antes da renderização para evitar flash.

---

## 5. Arquitetura de Arquivos

```
skillmatch-web/
├── index.html                    # Estrutura semântica, SEO, ponto de entrada (type="module")
├── assets/
│   ├── data/
│   │   └── vagas.json            # Fonte estática das vagas (seção 8.1)
│   ├── img/
│   │   └── logo.svg              # Logotipo vetorial
│   ├── scripts/
│   │   ├── main.js               # Orquestração: eventos, estados, ligação UI ↔ motor ↔ dados
│   │   ├── motor.js              # Regras puras: normalização, Vaga, VagaFrontEnd, ordenação, recomendação, closure
│   │   ├── dados.js              # I/O: fetch + validação do JSON, leitura/escrita segura do localStorage
│   │   └── ui.js                 # Renderização DOM (createElement/textContent), estados visuais, tema
│   └── styles/
│       └── index.style.css       # Estilos (Flexbox, tokens CSS, temas claro/escuro)
├── docs/
│   └── arquitetura.md
└── tests/
    ├── motor.test.js
    └── dados.test.js
```

### 5.1 Responsabilidades e dependências

| Módulo | Pode importar | Não pode |
|---|---|---|
| `motor.js` | — | Acessar DOM, `fetch` ou `localStorage` (100% puro e testável no Node) |
| `dados.js` | `motor.js` (classes) | Acessar DOM. Recebe `fetchFn` e `storage` por parâmetro para permitir testes |
| `ui.js` | — | Ter regra de negócio; usar `innerHTML` com dados dinâmicos |
| `main.js` | `motor.js`, `dados.js`, `ui.js` | Ter regra de cálculo |

Caminho de carregamento obrigatório: `fetch("./assets/data/vagas.json")`, sempre relativo, para funcionar no GitHub Pages em subdiretório.

---

## 6. Fluxo de Dados

```mermaid
flowchart LR
    LS[(localStorage<br/>skillmatch:perfil<br/>skillmatch:tema)] -->|lerPerfil<br/>try/catch + schema| F
    F[Formulário de perfil] -->|submit| V{Validação<br/>RN08 + RN01}
    V -->|inválido| ERR[Erros por campo]
    V -->|válido| M[Motor<br/>RN02–RN05]
    J[assets/data/vagas.json] -->|fetch + response.ok<br/>+ validação| D[dados.js<br/>Vaga / VagaFrontEnd]
    D -->|falha| EST[Estado de erro<br/>Tentar novamente]
    D -->|lista vazia| VAZ[Estado vazio]
    D -->|vagas| M
    M --> C[Cards ordenados<br/>ui.js]
    M --> R[Recomendação<br/>RN07]
    M --> CT[Contador de sessão<br/>closure]
    V -->|válido| S[salvarPerfil] --> LS
```

---

## 7. Interfaces dos Módulos (assinaturas)

```js
// motor.js
export function normalizarHabilidades(lista: string[]): string[]
export class Vaga {
  constructor({ id, titulo, empresa, modalidade, localizacao, salario, experienciaMinimaMeses, requisitos })
  calcularCompatibilidade(habilidades: string[]): { percentual: number, atendidos: string[], faltantes: string[] }
}
export class VagaFrontEnd extends Vaga {
  constructor({ ...dadosVaga, stackPrincipal })
  calcularCompatibilidade(habilidades: string[]) // sobrescrito com peso (RN05)
}
export function classificar(percentual: number): "Alta" | "Média" | "Baixa"
export function analisar(perfil, vagas): Resultado[]          // calcula + classifica + ordena (RN04)
export function compararResultados(a, b): number              // callback de sort
export function recomendarEstudos(resultados, limite = 3): { habilidade: string, frequencia: number }[]
export function criarContadorAnalises(): { incrementar(): number, obter(): number }

// dados.js
export async function carregarVagas(fetchFn = fetch, url = "./assets/data/vagas.json"): Promise<Vaga[]>
export function validarPerfil(entrada): { valido: boolean, erros: Record<string,string>, perfil?: Perfil }
export function lerPerfil(storage = localStorage): Perfil | null
export function salvarPerfil(perfil, storage = localStorage): boolean
export function limparPerfil(storage = localStorage): void
export function lerTema(storage = localStorage): "claro" | "escuro" | null
export function salvarTema(tema, storage = localStorage): boolean
```

> A notação de tipos acima é só documental. O código é JavaScript puro, com JSDoc.

---

## 8. Contratos JSON

### 8.1 `assets/data/vagas.json`

```json
{
  "versao": 1,
  "vagas": [
    {
      "id": "fe-jr-001",
      "tipo": "frontend",
      "titulo": "Desenvolvedor(a) Front-end Júnior",
      "empresa": "Empresa Exemplo",
      "modalidade": "remoto",
      "localizacao": "Brasil",
      "salario": { "min": 2500, "max": 3500 },
      "experienciaMinimaMeses": 6,
      "stackPrincipal": "javascript",
      "requisitos": ["javascript", "html", "css", "git"]
    },
    {
      "id": "geral-002",
      "tipo": "geral",
      "titulo": "Estágio em Desenvolvimento Web",
      "empresa": "Outra Empresa",
      "modalidade": "hibrido",
      "localizacao": "São Paulo - SP",
      "salario": null,
      "experienciaMinimaMeses": 0,
      "requisitos": ["html", "css"]
    }
  ]
}
```

| Campo | Tipo | Regra |
|---|---|---|
| `versao` | inteiro | Deve ser `1`. |
| `vagas` | array | Obrigatório; pode ser vazio (E6). Máximo de 200 itens. |
| `id` | string | Obrigatório; único; `^[a-z0-9-]{1,40}$`. |
| `tipo` | enum | `"frontend"` → `VagaFrontEnd`; `"geral"` → `Vaga`. |
| `titulo`, `empresa`, `localizacao` | string | Obrigatórios; 1 a 100 caracteres. |
| `modalidade` | enum | `"remoto"`, `"hibrido"`, `"presencial"`. |
| `salario` | objeto \| `null` | `{ min, max }`: inteiros em BRL, `0 ≤ min ≤ max`. `null` = "A combinar", que fica por último na ordenação por salário. |
| `experienciaMinimaMeses` | inteiro | 0 a 600. |
| `requisitos` | string[] | De 1 a 30 itens; normalizados pela RN01 no carregamento. |
| `stackPrincipal` | string | **Obrigatório só quando `tipo = "frontend"`**; precisa estar em `requisitos` após a normalização. |

**Política de validação:** item inválido é **descartado individualmente** e as demais vagas continuam. Se a raiz for inválida (não for objeto, `versao` diferente de 1 ou `vagas` não for array), a carga inteira falha (E5).

### 8.2 `localStorage`

**Chave `skillmatch:perfil`**
```json
{
  "versao": 1,
  "nome": "Ana",
  "area": "front-end",
  "experienciaMeses": 8,
  "habilidades": ["javascript", "html", "css"]
}
```
Ao ler, o objeto é revalidado pela RN08. Se for inválido, é descartado (E3).

**Chave `skillmatch:tema`**: string `"claro"` ou `"escuro"`. Qualquer outro valor é ignorado.

Nada mais é persistido. O contador de análises vive só na memória da sessão.

---

## 9. Segurança (OWASP) e Privacidade (LGPD)

### 9.1 Proteção contra XSS (OWASP A03 — Injection)
- Todo dado dinâmico (entrada do usuário, `vagas.json` e `localStorage`) é renderizado **somente** com `document.createElement` + `textContent`/`setAttribute`.
- **Proibido** usar `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function` ou `setTimeout(string)` com dados dinâmicos. `innerHTML = ""` só é aceito para limpar um container.
- Atributos dinâmicos ficam restritos a valores de enum já validados (ex.: classe CSS da faixa vinda de um mapa fixo `{ Alta: "faixa--alta", ... }`).
- `index.html` inclui uma CSP via `<meta http-equiv="Content-Security-Policy">`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'`. Nenhum script ou estilo inline.

### 9.2 Minimização de dados (LGPD art. 6º, III)
- O `localStorage` guarda **apenas** o perfil não sensível (nome/apelido, área, experiência, habilidades) e o tema.
- **Proibido** armazenar ou coletar senha, token, CPF, e-mail, telefone, endereço ou data de nascimento. O formulário não tem esses campos.
- O campo `nome` aceita apelido, e a interface deixa isso explícito ("Como prefere ser chamado(a)").
- Transparência: um texto curto perto do formulário informa que os dados ficam só no navegador, e o botão "Limpar meus dados" (RF12) atende ao direito de eliminação.
- Nenhum dado sai do navegador: não há analytics, cookies de terceiros nem requisições externas.

### 9.3 `JSON.parse` defensivo
```js
// padrão obrigatório em dados.js
try {
  const bruto = storage.getItem(CHAVE);
  if (bruto === null) return null;          // E2: primeira visita
  const obj = JSON.parse(bruto);
  return validarPerfil(obj).valido ? obj : descartar(); // E3
} catch {
  return descartar();                        // corrompido ou storage bloqueado
}
```
`setItem` também fica em `try/catch`, por causa de `QuotaExceededError` e do modo privado.

### 9.4 Validação do `fetch`
1. `try/catch` em volta do `fetch` (falha de rede → E4).
2. Verificar `response.ok`; se for `false`, lançar um erro controlado (E5).
3. `response.json()` dentro do `try` (JSON malformado → E5).
4. Validar raiz e itens contra a seção 8.1, descartando itens inválidos.
5. Mensagens de erro na UI são genéricas: sem stack trace, URL ou detalhe técnico. Em produção, sem `console.log` de payload.

### 9.5 Outras medidas
- `<a target="_blank">`, se houver, sempre com `rel="noopener noreferrer"`.
- Nenhum segredo ou chave no código (não há nenhuma integração que exija).
- Limites de tamanho na validação (RN08 e seção 8.1) evitam travar a UI com payloads grandes.

---

## 10. Diretrizes de UI/UX

**Referências:** Linear, Vercel (Geist) e Apple HIG — visual limpo, preciso e sem ornamentos.

| Aspecto | Diretriz |
|---|---|
| Paleta claro | Fundo `#FAFAFA`, superfície `#FFFFFF`, texto `#09090B`, texto secundário `#52525B`, borda `#E4E4E7` |
| Paleta escuro | Fundo `#09090B`, superfície `#111113`, texto `#FAFAFA`, texto secundário `#A1A1AA`, borda `#27272A` |
| Destaque | **Uma única cor** (`#2563EB`), reservada para a ação primária, o foco e os estados ativos. As faixas Alta/Média/Baixa usam rótulo textual + tons neutros/semânticos discretos, nunca só a cor. |
| Bordas e sombras | `1px solid var(--borda)`; raio de 8px; sem sombras difusas pesadas |
| Proibido | Gradientes neon, emojis como ícones, bordas grossas coloridas, animações exageradas |
| Tipografia | `-apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif`; `font-variant-numeric: tabular-nums` em percentuais e salários |
| Espaçamento | Múltiplos de 4px/8px, via tokens CSS (`--esp-1: 4px` … `--esp-8: 32px`) |
| Layout | **Somente Flexbox** (`flex-wrap` para a lista de cards); mobile-first com `min-width` media queries (640px, 1024px) |
| Toque | Alvos interativos ≥ 44×44px; inputs com `font-size ≥ 16px` (evita zoom no iOS); ação "Analisar" alcançável na zona do polegar no mobile |
| Acessibilidade | Contraste AA; `:focus-visible` com anel na cor de destaque; `<label>` em todos os campos; região de resultados com `aria-live="polite"`; `prefers-reduced-motion` respeitado; ícones SVG com `aria-hidden="true"` |
| Ícones | SVG inline de traço uniforme (estilo Lucide), sem fontes de ícone externas |

### 10.1 Os 4 estados da lista de vagas
| Estado | Apresentação |
|---|---|
| Carregando | 3 cards skeleton neutros, com `aria-busy="true"` |
| Vazio | Mensagem orientativa + ação ("Limpar filtro" ou "Preencha seu perfil para ver a compatibilidade") |
| Erro | Mensagem clara e genérica + botão "Tentar novamente", que refaz o `fetch` |
| Sucesso | Cards ordenados + bloco de recomendação + contador de análises |

---

## 11. Estratégia de Testes

### 11.1 Testes unitários automatizados
- **Ferramenta:** executor nativo `node:test` + `node:assert/strict`. Sem `package.json` e sem pacotes npm.
- **Requisito:** Node.js ≥ 22 (detecção automática de sintaxe ES Module em arquivos `.js`).
- **Comando:** `node --test tests/`
- **Isolamento:** `motor.js` é puro. `dados.js` recebe `fetchFn` e `storage` falsos (objetos em memória criados no próprio teste).

| Arquivo | Cenários obrigatórios |
|---|---|
| `tests/motor.test.js` | **Caminho feliz:** percentual correto (RN02). **Normalização:** espaços, maiúsculas, vazios e duplicatas (RN01). **Bordas:** requisitos vazios → 0; candidato sem habilidades → 0; 100%. **Faixas:** limites 0, 49, 50, 79, 80 e 100 (RN03). **Desempate:** os 4 níveis da RN04. **Herança:** `VagaFrontEnd instanceof Vaga`; peso 2 na stack (exemplo da RN05 = 60%); polimorfismo em `analisar`. **Recomendação:** frequência, empate alfabético, limite 3, lista vazia (RN07). **Closure:** contadores independentes, sem acesso direto ao estado interno (RN06). |
| `tests/dados.test.js` | **Fetch:** sucesso; `response.ok = false`; rejeição de rede; JSON malformado; raiz inválida; item inválido descartado; `tipo` instancia a classe correta; `stackPrincipal` fora de `requisitos` → descartado. **Storage:** `null` na primeira visita; JSON corrompido → `null` + chave removida; schema inválido; `setItem` lançando `QuotaExceededError` → `false`. **Validação de perfil:** cada regra da RN08 e seus limites. **Segurança:** strings com `<script>`, `<img onerror>` e `__proto__` são tratadas como texto e não poluem o protótipo; o perfil salvo não contém campos extras além do contrato. |

### 11.2 Checklist de validação manual no navegador
- [ ] Abrir com Live Server (servidor HTTP local; `file://` bloqueia o `fetch`).
- [ ] DevTools → modo responsivo em **360px** (mobile) e **1280px** (desktop): sem scroll horizontal e alvos ≥ 44px.
- [ ] Navegação só por teclado (Tab/Shift+Tab/Enter/Espaço): ordem lógica, foco sempre visível, sem armadilha de foco.
- [ ] Estados: carregando (Network throttling "Slow 3G"), erro (renomear `vagas.json` temporariamente), vazio (filtro sem resultado) e sucesso.
- [ ] `localStorage`: primeira visita (Application → Clear storage), valor corrompido manualmente e botão "Limpar meus dados".
- [ ] XSS: digitar `<img src=x onerror=alert(1)>` no nome/habilidades → aparece como texto literal.
- [ ] Console sem erros e aba Network sem requisições externas.
- [ ] Lighthouse (mobile): **Acessibilidade ≥ 90** e **SEO ≥ 90**.
- [ ] Tema claro/escuro: alternância, persistência após recarregar e contraste AA nos dois.
- [ ] Inspeção do CSS: nenhuma ocorrência de `display: grid`.

---

## 12. Definition of Done (por etapa)
1. Implementa só o que está neste documento.
2. `node --test tests/` passa sem falhas.
3. Checklist manual (11.2) aplicável à etapa verificado.
4. Nenhum uso de `innerHTML` com dado dinâmico, CSS Grid, framework ou dependência externa.
