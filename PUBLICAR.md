# EcoPlantão — publicação como página estática

Este pacote não precisa de servidor nem etapa de compilação. Publique juntos os três arquivos na mesma pasta: `index.html`, `core.js` e `modelo_b64.js`. A página usa ExcelJS 4.4.0 pelo CDN do cdnjs, então precisa de internet para carregar a biblioteca e gerar a planilha.

## GitHub Pages

1. Entre no GitHub e crie um repositório para o app. A página publicada será acessível pela internet; se sua conta não permitir Pages em repositórios privados, crie um repositório público.
2. No repositório, escolha **Add file → Upload files** e envie os três arquivos, sem colocá-los dentro de outra subpasta.
3. Abra **Settings → Pages**.
4. Em **Build and deployment**, selecione **Deploy from a branch**.
5. Escolha a branch `main` e a pasta `/(root)`; clique em **Save**.
6. Aguarde a publicação. O endereço do site aparece nessa mesma tela de Pages.

A cada atualização, envie a nova versão dos arquivos para o mesmo repositório. A documentação oficial está em [Criar um site do GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) e [Configurar a fonte de publicação](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Netlify Drop

1. Abra [Netlify Drop](https://app.netlify.com/drop) e entre ou crie uma conta para manter o site associado a você.
2. Descompacte o arquivo ZIP, se estiver usando o pacote ZIP.
3. Arraste a pasta que contém diretamente `index.html`, `core.js` e `modelo_b64.js` para a área de publicação.
4. Aguarde o deploy e abra o endereço gerado.
5. Para atualizar o site, arraste novamente a pasta com os arquivos atualizados para a área de deploy do projeto.

A documentação oficial está em [Publicar um site com Netlify Drop](https://docs.netlify.com/start/quickstarts/netlify-drop-quickstart/).

## Como os dados são guardados

Os plantões ficam no `localStorage` do navegador e não são enviados para um servidor. Isso significa que os dados não sincronizam entre aparelhos ou navegadores. As fotos anexadas servem de referência durante o preenchimento e não são armazenadas pelo app. Guarde cópias das planilhas baixadas.

O código publicado pode ser acessado por qualquer pessoa que consiga abrir o site. Não inclua informações de pacientes nos arquivos do projeto.

