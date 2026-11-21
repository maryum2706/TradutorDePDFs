# Tradutor de PDFs & Apresentações (PT → EN)

Uma ferramenta webapp em HTML5/JavaScript concebida para traduzir documentos e apresentações em formato PDF da língua portuguesa para a língua inglesa, **mantendo rigorosamente a estrutura, composição, coordenadas, fundos, imagens e elementos visuais idênticos**.

---

## 🚀 Como Iniciar

### Método 1: Clique Duplo (Recomendado no Windows)
Basta dar duplo clique no ficheiro:
```text
iniciar.bat
```
Isto iniciará o servidor local e abrirá automaticamente o navegador em `http://localhost:3000`.

### Método 2: Via Terminal (Node.js)
```bash
npm start
# ou
node server.js
```
Abra o navegador em: [http://localhost:3000](http://localhost:3000)

### Método 3: Abertura Direta em Navegador
Também pode abrir diretamente o ficheiro `index.html` em qualquer navegador web moderno (Google Chrome, Microsoft Edge, Mozilla Firefox, Safari).

---

## 🎯 Funcionalidades Principais

1. **Botão de Importação de PDF (Input)**:
   - Suporta arrastar e largar (Drag & Drop) ou seleção através do botão **"Importar Ficheiro PDF"**.
   - Inclui botão de teste rápido **"Carregar Apresentação de Exemplo (PT)"** com um slide de demonstração com temas escuros e claros, cartões de métricas e marcadores.
   - Deteta proporção e dimensões (ex: Widescreen 16:9 de apresentações ou formato A4 vertical).

2. **Preservação Idêntica da Composição & Elementos Visuais**:
   - **Motor Vetorial Nativo (Alta Fidelidade)**: Decomprime os fluxos de conteúdo do PDF original e remove os operadores de texto originais (`BT...ET`), mantendo 100% intactos todos os gráficos vetoriais, retângulos, gradientes, sombras, linhas, diagramas, imagens e logótipos.
   - **Correspondência Tipográfica e de Cor**: Extrai as cores exatas (RGB/Hex) de cada bloco de texto, estilos (negrito/regular) e tamanhos de fonte.
   - **Auto-Ajuste Inteligente (Auto-Fitting)**: Se a frase em inglês for ligeiramente mais extensa que a original em português, o motor ajusta dinamicamente a escala da fonte para que o texto caiba perfeitamente no cartão ou caixa original sem transbordar.

3. **Consola Interativa de Demonstração do Resultado (Output Console)**:
   - **Visualizador Comparativo em Tempo Real**:
     - Modo **Lado a Lado (Split)**: Permite comparar o slide original (PT) e o slide traduzido (EN).
     - Modo **Apenas Traduzido (EN)** ou **Apenas Original (PT)**.
     - Navegação por páginas e barra de miniaturas (*thumbnails*).
     - Controlos de Zoom (+, -, 100%).
   - **Consola de Registos de Execução**:
     - Terminal visual com histórico detalhado passo-a-passo (número de páginas, blocos identificados, traduções em curso, tempo decorrido).
   - **Inspetor & Editor de Textos**:
     - Lista todos os blocos de texto detetados na página ativa.
     - Permite ao utilizador ajustar manualmente qualquer tradução diretamente na tabela antes de exportar, com atualização visual instantânea no slide!

4. **Botão de Exportação do Resultado (Output)**:
   - Botão **"Exportar PDF Traduzido (.pdf)"**: Descarrega o PDF final traduzido mantendo o layout vetorial nítido.
   - Botão **"Exportar Slide Atual (.png)"**: Permite descarregar o slide visualizado em alta resolução.

---

## 🛠️ Tecnologias Utilizadas

- **HTML5 & CSS3 Moderno**: Interface responsiva com tema escuro elegante, efeitos de vidro (*glassmorphism*) e ícones vetoriais SVG nítidos.
- **PDF.js (Mozilla)**: Extração precisa de texto, posições espaciais, matrizes de transformação e renderização de alta fidelidade.
- **PDF-Lib**: Manipulação avançada de fluxos PDF, incorporação de tipografia e geração do ficheiro traduzido.
- **Pako**: Compressão e descompressão rápida de fluxos *FlateDecode/zlib* de PDFs.
- **MyMemory & Google GTX / Gemini AI (opcional)**: Motores de tradução rápida com dicionário corporativo e apresentação integrado.
