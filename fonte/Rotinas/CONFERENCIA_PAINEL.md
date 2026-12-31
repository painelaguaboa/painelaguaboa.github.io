# Conferência automática do painel (portão de publicação)

Criada em 27/11/2026 (horário de Brasília), a pedido do Matheus: "Esse dashboard tem que ser o mais confiável possível".

## Regras
1. **As planilhas são a única fonte da verdade.** O painel só lê e exibe. Não há dado embutido no HTML nem número calculado fora das tabelas sem rastreio.
2. **Portão de publicação.** Uma versão nova só vai para o site oficial se `conferir_painel.py` terminar com **OK 100%**, ou seja, código de saída 0. Isso vale contra a versão de teste e, depois da publicação, contra o oficial.
3. Uma divergência não se corrige no HTML. Corrija na planilha, com lançamento pela rotina e registro no LOG, ou corrija a extração.

## O que confere
| Área | Comparação |
|---|---|
| REDS | aba REGISTROS (planilha) × `reds_reg` (servidor): total, nº a nº e contagem por dia |
| Conferência | última DATA CONFERIDA da aba CONFERÊNCIA × servidor × faixa do site; conferência até ontem depois das 9h |
| R2 | todo dia até a data conferida que tem previsão no Controle de Operações Diárias precisa ter linhas na aba CARTÃO PROGRAMA x REDS |
| Cartão programa | por dia, previstas/com REDS: planilha × servidor × calendário do site |
| Operações | linhas da aba do mês: planilha × servidor × site |
| METAS | META e REALIZADO: planilha × servidor × site |
| CV (rol taxativo) | CV de Água Boa recalculado com REGISTROS × D_NATUREZAS_CV × linha CV_CRIMES da aba METAS (total e lista de REDS); CATEGORIA "crime violento" fora do rol; natureza do rol sem código na dimensão; visita A20001 indicada para crime fora do rol |
| Visita A20001 (regra 27/11) | META e REALIZADO da linha da aba METAS cujo indicador cita a regra de 27/11, escolhida pela DATA DE REFERÊNCIA mais recente (não pela última linha da sigla CV, que é a meta oficial P3/VTCV) |
| Visitas (v4.4.6) | aba CRIMES E VISITAS (servidor) × tela Visitas do site: 1 linha por código indicado (A20028, A20001, A20002/U33004) e situação igual à coluna STATUS DA VISITA |
| Escala (v4.5.1) | militares da grade da escala (servidor × site); nenhuma linha de efetivo, total ou legenda tratada como militar |
| Reposição de folga (v4.5.2) | saldo do mês anterior: card × página independente `?mes=` e aritmética (horas − limite); projeção, trimestre e previsão de fim do mês; regra da situação; reposição ≤ saldo (160 h/mês e 480 h/trimestre); datas contra a matriz da escala do servidor (turno previsto, antecedência, efetivo mínimo); link do WhatsApp (`https://wa.me/<número>?text=`) e aba pessoal |
| Carga horária (v4.6.0) | `ferramentas/conferir_carga_v460.py`: grade e LEGENDA da escala lidas **direto da planilha** (aba ÁGUA BOA; CSV `escala_AAAA-MM.csv` gravado com o conector Sheets) × resumo do painel de cada mês: dias abatidos (férias, licença, dispensa, afastamentos pela descrição da legenda), horas devidas (160 h × (dias − abatidos) ÷ dias), dias e horas de curso (8 h por dia, até 40 h por semana), saldo; telas Carga horária (390 e 1024 px): padrão no mês anterior, botões de mês, seletor, lista com barra e saldo, sem rolagem horizontal, sem “EFETIVO No Dia”, sem erro de JavaScript |
| Site | sem erro de JavaScript, sem cópia de dados embutida, total de REDS, REDS de Água Boa, faixa REDS visível com a data certa |

## Rotina diária (8h45, depois da R1)
1. Ler, com o conector Google Sheets (conta igreen) e `write_to_file: true`:
   - planilha REDS do mês (ID na CONFIG, coluna ID REDS):
     - `CARTÃO PROGRAMA x REDS!A1:K1000`
     - `CONFERÊNCIA!A1:D400`
     - `METAS!A1:M30`
     - `REGISTROS!A1:G1000`
     - `D_NATUREZAS_CV!A1:I200`
     - `REGISTROS!Z1:Z1000` (coluna VIOLÊNCIA DOMÉSTICA, que o servidor não envia), salva como REGISTROS_VD
   - planilha de operações (ID OPERAÇÕES da CONFIG): aba do mês `A1:D1000`.
2. Gravar os CSVs. Os nomes vão na mesma ordem dos intervalos lidos:
   ```
   cd /workspace/painel/v443/ferramentas
   python3 salvar_csv.py <arquivo_REDS> /workspace/painel/conferencia/planilhas CARTAO CONFERENCIA METAS REGISTROS D_NATUREZAS_CV REGISTROS_VD
   python3 salvar_csv.py <arquivo_OPS> /workspace/painel/conferencia/planilhas OPERACOES
   ```
3. Rodar em segundo plano. A leitura nova do servidor leva de 30 a 60 s.
   ```
   python3 conferir_painel.py --planilhas /workspace/painel/conferencia/planilhas --atualizar --site https://painelaguaboa.github.io/
   ```
4. Se o código de saída for 0 (OK 100%), não avisar ninguém; só registrar no LOG ("Conferência do painel — OK 100%").
5. Se for 1 (divergência) ou 2 (erro), mandar ao Matheus só a tabela de divergências do relatório `/workspace/painel/conferencia/AAAA-MM-DD_HHMMSS.md` e registrar no LOG. Se a causa for a R1 ou a R2, que é o caso comum (por exemplo "R2 pendente"), a rotina executa a etapa que faltou e roda a conferência de novo.

## Arquivos
- `ferramentas/conferir_painel.py`: a conferência.
- `ferramentas/salvar_csv.py`: converte a leitura do conector em CSV.

Estão no box em `/workspace/painel/v443/ferramentas/` e no Drive em Fonte/ferramentas. O relatório não leva dados pessoais.

## Virada de mês sem a planilha REDS
Desde 01/12/2026: se a planilha REDS do mês atual ainda não existir (servidor com `reds_reg`/`reds_conf`/`reds_metas` vazios e exportações só com cabeçalho), a conferência **não força números**. Ela registra “planilha REDS do mês atual ainda não disponível”, não exige “conferido até ontem” nem a linha CV_CRIMES, e confere se a faixa do site (`#aviso-reds-ate`) está visível com “REDS de <mês> ainda não disponível”. O portão de 100% neste caso só se cumpre com essa faixa visível e os demais totais zerados batendo entre planilha, servidor e site.

## Leitura das planilhas na virada de mês (02/12/2026)
Ler as planilhas com a conta que é dona do arquivo (a planilha REDS de dezembro está na conta ab.destacamento, conector default). Uma exportação só com cabeçalho, de planilha que já tem registros, passa a conferência sem que o painel esteja lendo os dados. Ver `Rotinas/VIRADA_DE_MES.md`.

## Carga horária (v4.6.0, 06/12/2026)
Rodar depois da conferência geral, contra o teste e depois contra o oficial:
```
python3 ferramentas/conferir_carga_v460.py --planilhas /workspace/painel/carga-v460/planilhas --site https://painelaguaboa.github.io/
```
Antes, gravar em `planilhas/escala_AAAA-MM.csv` o conteúdo CSV da aba ÁGUA BOA (A1:AH40) das planilhas “ESCALA DE <MÊS>” do mês anterior e do mês atual, lidas com o conector Google Sheets. Saída 0 = OK 100%.

## Leitura do CONTROLE de turno e IDs de dezembro (07/12/2026)
- Planilha REDS de dezembro: `1Nlv1MvS-6vZ1DR45wATa51oDFxDINLZpS0ocLNa_sJw`; controle de operações (aba DEZEMBRO): `1Ldrl-4hZpvotYZ103Lpi_yU2eej4rwKDSbnGDKp19V8`; escala de dezembro `1Y3h5ZT9IKqQaH3zESKAgpDp9UyP7Pzz-aR8F8UKFXkc`; escala de novembro `1UzOJMB8cggpEZwD7XQeFE5_qCz6Mx8_seRJUPEXo6AI` (aba ÁGUA BOA, A1:AH40).
- O CONTROLE de turno (`1SnbiJBhEqxigi0lKhafnQ3Oc4dU3Bz00UfvnhnM-JYM`, aba CONTROLE) tem ~1270 linhas e a leitura inteira sai truncada pelo conector. Os lançamentos novos ficam no fim da tabela: ler `A1195:S1271` (ajustar o início) e comparar linha a linha com `t_main` (colunas H a O), `t_esc` (B e C) e `t_hor` (S) do servidor; o índice do servidor é o número da linha da planilha menos 1.

## Visita devida conforme a natureza (15/12/2026)
- A checagem "REDS com visita A20001 devida: dimensão x aba CRIMES E VISITAS (indicação)" passou a aceitar o código de visita próprio da natureza: **A20002** quando o REDS é de violência doméstica (coluna VIOLÊNCIA DOMÉSTICA (S/N) = S, código U33004, CATEGORIA "violência doméstica/Maria da Penha" ou natureza com violência doméstica) e **A20028** quando é furto (C01155). O A20001 continua aceito.
- Motivo: o REDS 2026-057810403-001 (12/12/2026, ameaça com violência doméstica, Fazenda Curumim) tem A20002 indicado na aba CRIMES E VISITAS, e a conferência procurava A20001, gerando divergência falsa.
- A checagem continua acusando REDS com visita devida e sem nenhuma visita indicada, e A20001 indicado para REDS sem visita devida.
- A META da linha "regra de 27/11" continua comparada com o total de visitas devidas (3 em 15/12/2026).
- Resultado em 15/12/2026: 124 verificações, OK 100%. Teste negativo (indicação do 057810403 apagada numa cópia da leitura do servidor): a divergência volta a ser apontada.
- Backup da versão anterior: `conferir_painel.py.bak_1512` (Fonte/ferramentas).

## DATA DE REFERÊNCIA em número de série na aba METAS (17/12/2026)
- A função `dbr()` passou a ler datas gravadas como **número de série do Sheets** (dias desde 30/12/1899; ex.: 46372 = 16/12/2026), além do formato dd/mm/aaaa.
- Motivo: nas linhas 124 a 133 da aba METAS (referência 15/12 e 16/12/2026), a DATA DE REFERÊNCIA está gravada como número de série. A conferência não lia esse formato e escolhia a linha "regra de 27/11" de 14/12 (META 3), gerando a divergência falsa "META = visitas devidas: esperado 4, obtido 3" em 16/12 e 17/12. Com a correção, lê a linha de 16/12 (META 4 = 4 visitas devidas).
- A escolha continua pelo nome do indicador e pela DATA DE REFERÊNCIA mais recente, nunca pela posição da linha.
- Resultado em 17/12/2026: 135 verificações, 1 divergência, que não é do painel (R2 pendente em 15/12: as linhas de 15/12 da aba CARTÃO PROGRAMA x REDS não têm OPERAÇÃO PREVISTA). Teste negativo (META da linha de 16/12 trocada para 3 numa cópia da exportação): a divergência volta a ser apontada.
- Backup da versão anterior: `conferir_painel.py.bak_1712` (Fonte/ferramentas).
- Carga horária: usar a versão de 12/12/2026 do `conferir_carga_v460.py` (botões de mês de nov/2026 até o mês corrente). A cópia antiga acusa "três opções de mês" (157/159).

## Visita já registrada "Não" na conferência de visitas (31/12/2026)
- A checagem "Visitas (servidor x site)" passou a seguir a regra da v4.7.12 do site: "visita já registrada" igual a "Não" ou vazia conta como não feita, e status com "Pendente" conta como pendente mesmo sem o código da visita no texto.
- Motivo: desde 29/12/2026 a conferência acusava três visitas A20001 pendentes (2026-058550983-001, 2026-058811095-001 e 2026-059436545-001, com "visita já registrada" = "Não" e status "Pendente") como divergentes, porque qualquer texto preenchido, inclusive "Não", contava como visita feita. O site estava certo; o erro era do script.
- Resultado em 31/12/2026: a divergência de visitas deixou de aparecer (191 verificações, 1 divergência, que é a R2 pendente de 15/12, da planilha de origem). As visitas com "Sim" e REDS da visita continuam contadas como realizadas. Teste com casos sintéticos: "Não", "nao" e vazio = não feita; "Sim (...)" = feita; status "Pendente" = pendente mesmo com "Sim".
- Backup da versão anterior: `conferir_painel.py.bak_3112` (Fonte/ferramentas).
