# Virada de mês do painel (checklist)

Criado em 02/12/2026 (horário de Brasília), depois que dezembro entrou sem REDS e sem operações no painel.

O servidor (Apps Script, executa como matheus.igreen.energy@gmail.com) já troca de mês sozinho: lê a linha do mês na aba CONFIG da planilha CONTROLE OPERAÇÕES POG 2026 e, quando um ID está vazio, procura o arquivo pelo nome. Ele só enxerga arquivos que essa conta consegue abrir. Se não enxergar, devolve vazio, sem erro e sem aviso (o painel mostra “REDS de <mês> ainda não disponível”).

## Em todo dia 1º (ou ao criar os arquivos do mês)
1. **Planilha REDS do mês** (“REDS <MÊS> <ANO> - M0876 - ANÁLISE”): se foi criada na conta ab.destacamento, **compartilhar como leitor com matheus.igreen.energy@gmail.com** e gravar o ID na CONFIG, coluna **ID REDS**, na linha do mês.
2. **Documento “CONTROLE DE OPERAÇÕES DIÁRIAS – <MÊS>/<ANO>”** (Google Doc, nome exato, tabela DATA | DIA DA SEMANA | ATIVIDADES) na pasta **07 OPERAÇÕES E EVENTOS** (10RkLBt0o4KC16Z_e0DXXRYGmBQy5cH-g). Um .docx precisa ser convertido para Google Docs. O servidor lê a tabela; o RESUMO GERAL só entra se os títulos tiverem estilo de título (o painel não usa o resumo).
3. **Escala do mês** (ID ESCALA na CONFIG; hoje já cadastrado) e abas do mês de abastecimento e de operações (aba com o nome do mês).
4. **R2 do dia 01:** lançar no CARTÃO PROGRAMA x REDS as previsões do documento para o dia (sem apagar nem alterar linhas antigas).
5. **Conferência** (`ferramentas/conferir_painel.py`): ler as exportações **com a conta dona da planilha** (em dezembro, a conta default/ab.destacamento). Exportação só com cabeçalho quando a planilha tem registros esconde o problema. A conferência acusa “REDS na planilha e fora do servidor” e explica a causa.

## Proposta (precisa do Matheus implantar o Code.gs)
Acrescentar em `fontesDoMes_` um aviso quando `idReds` ficar vazio: `avisos.push('Planilha REDS de <mês> não encontrada ou sem acesso para a conta do site.')`, para o painel e a conferência acusarem a falha em vez de ficar em silêncio.
