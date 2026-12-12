# EcoPlantão — prévia local

Esta prévia permite experimentar o fluxo de hospitais, regras, lançamentos e relatórios no navegador. Ela não tem conta/login real nem sincronização.

## Publicar no GitHub Pages para testar

1. Baixe e descompacte `EcoPlantao-previa-GitHub.zip`.
2. No repositório `EcoPlantao`, use **Add file → Upload files**.
3. Envie a pasta `preview` que veio dentro do ZIP. Os arquivos devem ficar em `preview/index.html`, `preview/styles.css` e `preview/app.js`; assim a versão atual na raiz permanece intacta.
4. Faça o commit e aguarde o GitHub Pages atualizar. A prévia ficará em `https://SEU-USUARIO.github.io/EcoPlantao/preview/`.

## O que testar

- A prévia começa sem hospitais cadastrados. Crie cada hospital e configure suas regras.
- Para cada turno, adicione vários cartões de exame, um por paciente. Atendimento e nome ficam lado a lado.
- Sem marcar “Exame especial”, o tipo é transtorácico. Ao marcar, selecione estresse, transesofágico ou strain.
- Edite o peso de cada tipo; ele pode variar por hospital. BIP/sobreaviso e intraoperatório são lançamentos à parte. No BIP, registre também atendimento e nome do paciente.
- Para o modelo por período, exames no mesmo dia e com o mesmo turno são agrupados.
- A aba Relatórios mostra valores por dia e pelo mês e exporta um arquivo Excel `.xlsx` com abas de demonstrativo e produção, seguindo a organização da planilha do Morumbi.
- A cópia de segurança exporta/importa os dados desta prévia em JSON.

## Limites desta prévia

Os registros ficam no armazenamento local deste navegador. Eles não acompanham o usuário entre iPhone e Mac, e não há recuperação de senha, autenticação nem banco remoto. A geração do Excel usa ExcelJS pelo CDN, então precisa de internet. Não use informações reais de pacientes nesta versão.

Para a versão com conta real, será necessário conectar o app a um serviço de autenticação e banco de dados e configurar controles de acesso antes de armazenar informações identificáveis.
