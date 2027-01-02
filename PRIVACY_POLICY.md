# Política de privacidade do Meetily Live Plus

*Versão de 2 de janeiro de 2027, válida a partir da 1.9.7 do aplicativo.*

O Meetily Live Plus é um aplicativo da Tech Fernandes (R L Fernandes LTDA, CNPJ 57.285.516/0001-47, Curitiba/PR). É uma versão modificada do [Meetily](https://github.com/Zackriya-Solutions/meetily), da Zackriya Solutions, e não é a versão oficial. A Zackriya Solutions não recebe dados deste aplicativo nem responde por ele.

**Em resumo:** áudio, transcrições e resumos ficam no seu computador. O texto só sai dele se você escolher uma IA na nuvem ou ligar um recurso que usa a internet. O aplicativo só envia dados de uso se você autorizar.

## O que fica no seu computador

- Gravações de áudio, transcrições, resumos, tarefas, clientes, participantes e vozes salvas.
- As suas configurações e o glossário.
- As chaves de API, no cofre do sistema: Keychain no Mac, Gerenciador de Credenciais no Windows, Secret Service no Linux. Se o cofre não estiver disponível, no banco local do aplicativo.

A transcrição é sempre feita no computador: **o áudio nunca é enviado**. O aplicativo não criptografa o banco nem os arquivos de áudio; eles contam com a proteção do seu sistema, como o FileVault ou o BitLocker.

## O que usa a internet

| Quando | Para onde | O que vai |
|---|---|---|
| Ao baixar um modelo de IA | Hugging Face, GitHub ou o repositório do Ollama | O pedido do arquivo. Nenhum dado de reunião. |
| Ao abrir o aplicativo e de tempos em tempos | GitHub | A consulta por versão nova. Nenhum dado de reunião. |
| Se você escolher uma IA na nuvem para o resumo | Anthropic, OpenAI, OpenRouter, Groq ou o servidor que você configurar | O texto da transcrição, as suas perguntas e instruções e o que ajuda a entender a conversa: participantes, cliente, projeto, assunto, pauta, categoria e etiquetas da reunião. Da sua lista de clientes, só os nomes que começam com o som de alguma palavra dita na conversa. Essa escolha vale também para a ajuda ao vivo, as tarefas, a classificação e as perguntas às reuniões, que enviam trechos das reuniões consultadas. Na ajuda ao vivo, o seu perfil, o glossário e as reuniões anteriores não são enviados. |
| Se você ligar a pesquisa na internet da ajuda ao vivo (vem desligada) | Wikipédia e DuckDuckGo | Termos ditos na reunião que o aplicativo não conhece: siglas, expressões entre aspas e **nomes próprios**, um por vez, sem o resto da conversa. |
| Se você testar a conexão com o Jev (vem desligada) | TypeSafe AI ou o servidor que você configurar | A sua chave e uma pergunta de teste. Nenhum recurso desta versão envia dados de reunião a ele. |
| Se você ligar os dados de uso (vêm desligados) | Servidor da Tech Fernandes | Uma vez por semana, o resumo descrito em [Dados de uso](#dados-de-uso-só-com-a-sua-autorização). Nenhum conteúdo de reunião. |

Como em qualquer acesso à internet, esses serviços veem o seu endereço de rede. Cada um segue a própria política de privacidade.

O Ollama e a IA do próprio aplicativo rodam no seu computador, a menos que você aponte o Ollama para outro endereço.

## Dados de uso, só com a sua autorização

O Meetily Live Plus não envia dados de uso, a menos que você aceite. O pedido aparece uma vez, e a opção fica nas configurações do app, desligada até você ligar. Recusar não tira nenhuma função.

Se você aceitar, o app envia uma vez por semana, ao servidor da Tech Fernandes, um resumo com: a versão do app, o sistema e a versão principal dele, o tipo de processador, o idioma do app, em quantos dias você o usou, há quanto tempo ele está instalado, quais funções você usou e quais tipos de falha aconteceram. As quantidades vão em faixas, como “3 a 5”. No Meetily, o resumo também traz a memória do computador, em faixa, e se os resumos foram feitos com IA local ou na nuvem. Áudio, transcrições, resumos de reunião, tarefas, perguntas e nomes de participantes ou clientes nunca fazem parte dele.

O resumo não leva o seu nome, e-mail, chave de licença nem código do computador. Como em qualquer acesso à internet, o servidor vê o seu endereço de rede, mas não o guarda junto com o resumo. Usamos esses dados só para decidir o que corrigir e melhorar. Não os vendemos nem os enviamos a empresas de publicidade ou de análise.

Você pode ver nas configurações do app o último resumo enviado e desligar a opção quando quiser. Ao desligar, nada mais é enviado. Cada resumo é apagado em até 90 dias; depois ficam só totais. Como o resumo não identifica você, não conseguimos localizar e apagar um envio específico antes desse prazo. A base legal é o seu consentimento.

As contagens e o registro técnico ficam em arquivos no seu computador. O app não envia relatórios de erro.

## Outras pessoas na reunião

O aplicativo grava e transcreve a voz de quem participa. Avisar as pessoas e ter o acordo delas, quando a lei pedir, cabe a quem grava. As vozes salvas servem para reconhecer quem fala, ficam só no seu computador e podem ser vistas e apagadas em Configurações, na seção Vozes salvas.

## Meetily Plus (IA da Tech Fernandes na nuvem)

**Não está disponível na versão 1.9.0:** o aplicativo não oferece o serviço e não envia nada a ele. Esta parte descreve como ele funcionaria e será revista antes de ser ligada.

- **O que seria enviado, só com o Meetily Plus escolhido como IA:** o texto da transcrição, as suas anotações e perguntas, a sua chave e um código de mão única do número interno da reunião, usado para contar reuniões. Nunca o áudio.
- **Quem processaria:** o servidor da Tech Fernandes (techfernandes.com.br) e a DeepSeek, empresa da China. Segundo a [política de privacidade](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) e os [termos de uso](https://cdn.deepseek.com/policies/en-US/deepseek-terms-of-use.html) dela, lidos em 26 de dezembro de 2026, os dados ficam na China, sem prazo fixo, e podem ser usados, depois de desidentificados, para melhorar os serviços e modelos. Não encontramos um jeito de recusar isso próprio da API.
- **O que o servidor da Tech Fernandes guardaria:** não guarda o texto nem a resposta. Guarda, por chave, a quantidade de tokens e de reuniões e as datas; por reunião, o código citado acima e a data; no teste grátis, um código de mão única do identificador do computador (o original nunca é enviado), um código feito do endereço de rede, apagado em até 2 dias, e a data. O registro do servidor guarda rota e horário, sem o endereço de rede, e é substituído conforme enche.
- **Prazos:** os registros do teste grátis serão apagados 12 meses depois do início; o servidor ainda não faz isso, e o teste não será oferecido antes. Os demais não têm prazo fixo. As cópias de segurança são guardadas por até 12 meses.

## Como apagar os seus dados

Ao excluir uma reunião, ela sai do aplicativo com a transcrição e o resumo. O áudio e a cópia da transcrição na pasta de gravações só são apagados se você marcar essa opção na hora de excluir. As tarefas que você criou, editou ou concluiu ficam na lista de tarefas, e o que você exportou para outro lugar continua lá.

Para apagar tudo, feche o aplicativo e apague a pasta de dados e a de gravações, que aparecem em Configurações. No Mac, a pasta de dados é `~/Library/Application Support/com.techfernandes.meetilylive`; no Windows, `%APPDATA%\com.techfernandes.meetilylive`; no Linux, `~/.local/share/com.techfernandes.meetilylive`. As chaves de API ficam no cofre do sistema: apague-as antes, nas configurações da IA, ou no próprio cofre. Desinstalar o aplicativo não apaga nada disso.

## Os seus direitos e contato

A Tech Fernandes não tem acesso ao que fica no seu computador e, por isso, não consegue ver, corrigir nem apagar as suas reuniões. Para dúvidas, ou para exercer os direitos da LGPD sobre outros dados, escreva para privacidade@techfernandes.com.br. A [política geral da Tech Fernandes](https://techfernandes.com.br/privacidade/) vale para o site e para as compras.

## Mudanças

O histórico deste documento é público, no [repositório do aplicativo](https://github.com/TechFernandesLTDA/meetily/commits/main/PRIVACY_POLICY.md). Mudanças importantes aparecem nas notas da versão.
