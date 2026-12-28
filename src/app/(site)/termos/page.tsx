import type { Metadata } from 'next';
import Link from 'next/link';
import { getBrand, getCompany } from '@/server/settings';
import { formatDocument } from '@/lib/cpf';
import { formatCents } from '@/lib/money';
import { MONTHLY_PLANS, aiDailyLabel, planRange, TRIAL_DAYS } from '@/lib/monthly-pricing';
import { TERMS_UPDATED_LABEL, TERMS_VERSION } from '@/lib/legal';
import { Highlight, LegalDoc } from '@/components/legal/doc';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Termos de uso' };

export default async function TermsPage() {
  const [brand, company] = await Promise.all([getBrand(), getCompany()]);
  const nome = brand.nome;
  const empresa = company.razaoSocial ?? nome;
  const doc = company.cnpj ? `${company.cnpj.length === 14 ? 'CNPJ' : 'CPF'} ${formatDocument(company.cnpj)}` : null;
  const contato = brand.emailSuporte;
  const privacidade = company.emailPrivacidade ?? brand.emailSuporte;
  const foro = company.foro ? `da comarca de ${company.foro}` : 'da comarca da sede da empresa indicada no item 1';

  return (
    <LegalDoc title="Termos de uso e condições de assinatura" updated={TERMS_UPDATED_LABEL} version={TERMS_VERSION}>
      <Highlight>
        <p><strong>Leia com atenção.</strong> Para criar uma conta, você precisa marcar a caixa que diz que leu e aceita estes termos e a <Link href="/privacidade" className="underline">política de privacidade</Link>. Sem esse aceite, a conta não é criada. Se você não concorda com alguma regra, não crie a conta e não use a plataforma.</p>
        <p className="mt-2"><strong>Resumo em linguagem simples</strong> (não substitui o texto completo): o {nome} é uma ferramenta de tecnologia para a sua loja vender pela internet. Quem vende, entrega e responde pelos produtos é a loja. Você tem {TRIAL_DAYS} dias grátis depois de assinar e pode cancelar antes sem pagar nada. Depois, paga uma mensalidade pelo plano que corresponde aos pedidos online do mês, sem taxa por pedido. É proibido usar o sistema para fraude, explorar falhas ou tentar tirar vantagem de erros. Encontrou uma falha? Avise e não use.</p>
      </Highlight>

      <h2 id="quem-somos">1. Quem somos</h2>
      <p>A plataforma {nome} é oferecida por <strong>{empresa}</strong>{doc ? `, inscrita no ${doc}` : ''}{company.endereco ? `, com sede em ${company.endereco}` : ''} (“{nome}”, “nós”).</p>
      <p>Contato: {contato ? <a className="underline" href={`mailto:${contato}`}>{contato}</a> : 'pelos canais indicados no rodapé do site'}{brand.whatsappSuporte ? <> · WhatsApp <a className="underline" href={`https://wa.me/${brand.whatsappSuporte}`}>+{brand.whatsappSuporte}</a></> : ''}. Assuntos de dados pessoais: {privacidade ? <a className="underline" href={`mailto:${privacidade}`}>{privacidade}</a> : 'pelos mesmos canais'}.</p>

      <h2 id="definicoes">2. Palavras usadas nestes termos</h2>
      <ul>
        <li><strong>Plataforma:</strong> o site, o painel, o cardápio online, o robô do WhatsApp, os aplicativos instaláveis e todos os recursos do {nome}.</li>
        <li><strong>Loja ou Assinante:</strong> a pessoa jurídica (ou o empresário individual) que cria a conta e usa a plataforma no seu negócio.</li>
        <li><strong>Usuário:</strong> qualquer pessoa que entra no painel com login e senha: o titular da conta e os funcionários que a loja cadastrar.</li>
        <li><strong>Consumidor:</strong> o cliente da loja, que vê o cardápio e faz pedidos. Para pedir pelo cardápio online, o consumidor cria uma conta de cliente e aceita os <Link href="/termos-cliente" className="underline">termos de uso do cliente</Link>, que dizem que a loja é quem vende e responde pelos produtos e pela entrega.</li>
        <li><strong>Conteúdo da loja:</strong> tudo o que a loja coloca na plataforma: nome, marca, produtos, preços, fotos, descrições, horários, taxas de entrega, cupons, mensagens e configurações.</li>
        <li><strong>Plano:</strong> a faixa de mensalidade (Essencial, Pro ou Premium) definida pela quantidade de pedidos online concluídos no mês.</li>
      </ul>

      <h2 id="aceite">3. Aceite, idade e poderes</h2>
      <ol>
        <li>Ao marcar a caixa “Li e aceito” e criar a conta, você celebra um contrato com o {nome} por meio eletrônico. As partes reconhecem esse aceite como válido e como prova de concordância, nos termos do art. 10, § 2º, da Medida Provisória 2.200-2/2001 e do art. 107 do Código Civil.</li>
        <li>Registramos a data, a hora, o endereço IP, o navegador e a versão dos termos aceita. Esse registro serve de prova do aceite.</li>
        <li>Para criar conta, você declara ter <strong>18 anos ou mais</strong> e plena capacidade civil, e, se agir em nome de uma empresa, ter poderes para contratar por ela. A empresa responde pelos atos de quem criou a conta em seu nome.</li>
        <li>Funcionários cadastrados pela loja também precisam aceitar estes termos no primeiro acesso. A loja responde pelo que eles fizerem no painel.</li>
        <li>Quando estes termos mudarem de forma relevante, o painel pede um novo aceite antes de continuar (item 19).</li>
      </ol>

      <h2 id="servico">4. O que a plataforma faz (e o que não faz)</h2>
      <ol>
        <li>O {nome} é um <strong>software oferecido como serviço</strong>: cardápio digital, recebimento e gestão de pedidos, PDV, mesas, cozinha, estoque, caixa, relatórios, robô do WhatsApp (com inteligência artificial opcional) e integrações. Concedemos à loja uma licença de uso não exclusiva, intransferível e revogável, enquanto a assinatura estiver ativa.</li>
        <li><strong>O {nome} não vende, não fabrica, não prepara, não entrega e não garante os produtos da loja.</strong> Não somos restaurante, marketplace, intermediário da venda, empresa de entregas nem instituição de pagamento. A venda é feita diretamente entre a loja e o consumidor; o {nome} não é parte dessa relação.</li>
        <li>O Pix online funciona na conta de pagamento da própria loja (Asaas). O dinheiro vai para a loja; não recebemos, não guardamos e não repassamos os valores dos pedidos.</li>
        <li>Podemos melhorar, mudar ou retirar recursos. Se retirarmos um recurso essencial que a loja usa, avisaremos com antecedência razoável, e a loja pode cancelar sem multa.</li>
      </ol>

      <h2 id="conta">5. Conta, senha e segurança</h2>
      <ol>
        <li>Os dados do cadastro precisam ser verdadeiros, completos e atualizados. Dados falsos permitem recusar ou encerrar a conta.</li>
        <li>Login e senha são pessoais. A loja cuida da guarda das senhas e das permissões que dá a cada funcionário. Tudo o que for feito com um login válido é considerado feito pela loja.</li>
        <li>Suspeitou de acesso indevido? Troque a senha e avise o suporte imediatamente.</li>
        <li>Podemos pedir documentos para confirmar identidade, empresa ou poderes, e suspender cadastros com indícios de fraude até a confirmação.</li>
      </ol>

      <h2 id="planos">6. Planos, teste grátis e pagamento</h2>
      <ol>
        <li><strong>Planos vigentes</strong> (valores mensais):
          <ul>{MONTHLY_PLANS.map(p => <li key={p.code}>{p.name}: {formatCents(p.cents)} por mês, {planRange(p)}, IA do WhatsApp com {aiDailyLabel(p.aiDaily)}.</li>)}</ul>
          Todos os planos têm todos os recursos. Não há taxa por pedido nem taxa de adesão.
        </li>
        <li><strong>Assinatura e teste grátis.</strong> Depois de criar a conta e cadastrar a loja, você escolhe um plano e confirma a assinatura. Os <strong>{TRIAL_DAYS} dias grátis começam na confirmação</strong>, com todos os recursos. Antes de confirmar, a tela mostra o valor e a data da primeira cobrança. O teste vale <strong>uma única vez por loja</strong> (mesmo CNPJ, CPF, responsável ou estabelecimento). Criar contas novas para ganhar outro teste é proibido e permite cobrar os períodos usados.</li>
        <li><strong>Quais pedidos contam.</strong> Contam os pedidos feitos pelo cardápio online ou pelo link do WhatsApp e concluídos no mês. Não contam pedidos de balcão (PDV), de mesa, cancelados e de teste.</li>
        <li><strong>Plano do mês.</strong> A fatura de cada mês sai pelo plano correspondente à quantidade de pedidos que contam naquele mês, para cima ou para baixo. A loja nunca é bloqueada por passar do limite; o painel avisa quando chega a 80% e quando passa.</li>
        <li><strong>Fatura.</strong> A fatura do mês fecha no início do mês seguinte e vence 7 dias depois. O primeiro mês depois do teste, e o mês do cancelamento, são cobrados de forma proporcional aos dias.</li>
        <li><strong>Forma de pagamento.</strong> Pix, boleto ou outro meio indicado na fatura. Enquanto a cobrança automática não estiver disponível, o pagamento é combinado com o suporte e registrado pela plataforma.</li>
        <li><strong>Atraso.</strong> Fatura em atraso tem multa de 2%, juros de 1% ao mês e correção monetária pelo IPCA. Depois de 7 dias de atraso, os recursos podem ser restringidos; depois de 30 dias, a conta pode ser suspensa e o débito cobrado, inclusive por protesto ou registro em cadastros de inadimplentes, sempre com aviso prévio.</li>
        <li><strong>Reajuste e mudança de preço.</strong> Os valores podem ser reajustados uma vez por ano pelo IPCA. Outras mudanças de preço ou de faixas são avisadas com pelo menos 30 dias de antecedência, e a loja pode cancelar sem multa antes de valerem.</li>
        <li><strong>Erros evidentes.</strong> Erro material claro de sistema ou de cálculo (por exemplo, uma fatura zerada por falha, um preço exibido com um dígito a menos ou pedidos contados em dobro) não gera direito adquirido e pode ser corrigido para mais ou para menos, com aviso. A loja tem 15 dias para contestar a correção.</li>
        <li>Os tributos incidentes já estão nos valores. O documento fiscal da mensalidade é emitido conforme a legislação aplicável.</li>
      </ol>

      <h2 id="cancelamento">7. Cancelamento</h2>
      <ol>
        <li>A loja pode cancelar quando quiser, no painel, em <strong>Plano e cobrança</strong>. Não há fidelidade nem multa.</li>
        <li><strong>Cancelando durante o teste grátis, não há cobrança.</strong> Depois do teste, cobra-se só a parte proporcional do mês até o dia do cancelamento. Mensalidades de períodos já usados não são devolvidas.</li>
        <li>Se a loja for considerada consumidora, o direito de desistir em 7 dias da contratação (art. 49 do Código de Defesa do Consumidor) fica garantido; na prática, ele está coberto pelo teste grátis, que é maior.</li>
        <li>Com o cancelamento, o cardápio sai do ar. Os dados ficam guardados por pelo menos 90 dias para exportação ou reativação. Depois desse prazo, podem ser apagados ou anonimizados, salvo o que a lei obriga a guardar (item 15 e política de privacidade). A loja pode pedir a exclusão antes, pelo canal de privacidade.</li>
      </ol>

      <h2 id="loja">8. Responsabilidades da loja</h2>
      <p>A loja é a única responsável, perante consumidores, autoridades e terceiros, por:</p>
      <ul>
        <li>seus produtos e serviços: qualidade, segurança, preparo, higiene, conservação, validade, quantidade, entrega, prazos, trocas, devoluções e reembolsos;</li>
        <li>o conteúdo da loja: preços, descrições, fotos (inclusive direitos de imagem e autorais), ingredientes, <strong>alergênicos</strong>, informações nutricionais, promoções, cupons e programa de fidelidade;</li>
        <li>licenças, alvarás, vigilância sanitária, normas de alimentos e bebidas, e a proibição de vender bebida alcoólica a menores de 18 anos (a idade deve ser conferida na entrega ou retirada);</li>
        <li>o cumprimento do Código de Defesa do Consumidor perante os seus clientes, inclusive atendimento, informação clara e preço anunciado;</li>
        <li>impostos da sua atividade e a emissão de nota fiscal ao consumidor (os recibos da plataforma não são documento fiscal);</li>
        <li>entregadores e funcionários: qualquer vínculo é da loja, não do {nome};</li>
        <li>pagamentos recebidos, estornos, contestações (chargeback) e a relação com o Asaas ou outro meio de pagamento;</li>
        <li>os dados pessoais dos seus clientes, como controladora nos termos da LGPD (item 15);</li>
        <li>as mensagens enviadas pelo WhatsApp, que devem seguir as regras do WhatsApp/Meta, sem spam e com autorização do cliente para mensagens promocionais;</li>
        <li>as respostas do robô e da inteligência artificial: a loja escolhe ligar a IA, configura as informações dela e confere o que ela responde. A IA pode errar; as informações oficiais são as da loja.</li>
      </ul>

      <h2 id="proibido">9. Usos proibidos</h2>
      <p>É proibido, diretamente ou por outra pessoa:</p>
      <ol>
        <li>usar a plataforma para qualquer atividade ilegal, ou para vender produtos proibidos ou sem autorização (drogas, armas, medicamentos controlados, produtos falsificados, animais silvestres, conteúdo adulto, entre outros);</li>
        <li>fazer pedidos falsos, fraudar pagamentos, lavar dinheiro ou enganar consumidores;</li>
        <li>enviar spam, mensagens não autorizadas ou conteúdo ofensivo, discriminatório ou que viole direitos de terceiros;</li>
        <li>acessar ou tentar acessar dados, contas ou painéis de outras lojas, ou áreas restritas da plataforma;</li>
        <li><strong>procurar, testar ou explorar falhas</strong>, erros, vulnerabilidades ou brechas de segurança sem autorização por escrito do {nome};</li>
        <li><strong>se aproveitar de erro do sistema</strong> para obter vantagem: pedidos ou mensalidades sem pagar, plano diferente do devido, isenção, créditos, acesso a recursos ou dados;</li>
        <li><strong>burlar a contagem de pedidos ou a cobrança</strong>, por exemplo lançando pedidos online como balcão, cancelando pedidos já entregues, dividindo a loja em várias contas ou usando outra conta para o mesmo estabelecimento;</li>
        <li>copiar, modificar, descompilar, fazer engenharia reversa, revender, alugar ou sublicenciar a plataforma, ou usá-la para criar produto concorrente;</li>
        <li>usar robôs, raspagem de dados (scraping), ataques de negação de serviço, vírus ou qualquer meio que sobrecarregue, danifique ou contorne a plataforma e seus limites;</li>
        <li>usar a marca {nome} sem autorização ou se passar pelo {nome}, por outra loja ou por outra pessoa.</li>
      </ol>
      <p>Violar este item é falta grave: permite suspender ou encerrar a conta na hora, cobrar o que for devido e as perdas e danos, e comunicar as autoridades. Algumas dessas condutas são crime, como invasão de dispositivo informático (art. 154-A do Código Penal, incluído pela Lei 12.737/2012) e estelionato (art. 171 do Código Penal).</p>

      <h2 id="falhas">10. Falhas e vulnerabilidades: avise, não use</h2>
      <ol>
        <li>Quem encontrar uma falha, erro ou vulnerabilidade deve <strong>avisar o suporte em até 48 horas</strong>, com uma descrição simples, e <strong>não deve usá-la</strong>, divulgá-la publicamente antes da correção, nem acessar, alterar ou baixar dados além do mínimo necessário para mostrar o problema.</li>
        <li>Quem agir assim, de boa-fé, não sofrerá nenhuma medida por ter encontrado a falha.</li>
        <li>Vantagem obtida por falha ou erro do sistema não gera direito algum: os valores serão cobrados ou estornados e o benefício desfeito. Quem explora uma falha de propósito, ou deixa de avisar para tirar proveito, age contra a boa-fé (arts. 187 e 422 do Código Civil) e não pode pedir indenização por prejuízos causados pela própria conduta, nem pela correção da falha.</li>
      </ol>

      <h2 id="disponibilidade">11. Funcionamento, manutenção e suporte</h2>
      <ol>
        <li>Trabalhamos para a plataforma ficar disponível o tempo todo e mantemos cópias de segurança. Ainda assim, nenhum sistema na internet funciona sem nenhuma interrupção, e <strong>não garantimos funcionamento ininterrupto ou livre de erros</strong>.</li>
        <li>Pode haver paradas para manutenção, de preferência em horários de pouco movimento e com aviso quando planejadas.</li>
        <li>A plataforma depende de serviços de terceiros: internet, energia, hospedagem, banco de dados, WhatsApp/Meta, Asaas, Google, provedores de e-mail e de inteligência artificial. Falhas desses serviços fogem ao nosso controle.</li>
        <li>A loja deve ter um meio alternativo de receber pedidos (telefone, por exemplo) e guardar os próprios registros importantes (relatórios, dados fiscais), que podem ser exportados no painel.</li>
        <li>O suporte é prestado pelos canais do site, em horário comercial, e responde por ordem de chegada e urgência.</li>
      </ol>

      <h2 id="limites">12. Limites da nossa responsabilidade</h2>
      <ol>
        <li>O {nome} não responde por:
          <ul>
            <li>a relação entre a loja e seus consumidores, nem por produtos, entregas, preços, qualidade, alergias, intoxicações ou atendimento da loja;</li>
            <li>o conteúdo da loja e as informações que ela cadastra;</li>
            <li>falhas de internet, energia, aparelhos, impressoras ou redes da loja e de terceiros (item 11.3);</li>
            <li>caso fortuito ou força maior (art. 393 do Código Civil), como desastres, greves, ataques em larga escala, ordens de autoridades ou quedas gerais de provedores;</li>
            <li>atos de funcionários ou pessoas a quem a loja deu acesso, ou o uso da conta com a senha correta;</li>
            <li>uso da plataforma em desacordo com estes termos ou com a lei;</li>
            <li>respostas da inteligência artificial e do robô do WhatsApp configurados pela loja (item 8);</li>
            <li>lucros cessantes, vendas que deixaram de acontecer, perda de chance, danos indiretos ou danos à imagem, na medida permitida pela lei.</li>
          </ul>
        </li>
        <li>Quando houver responsabilidade do {nome}, a indenização total fica limitada ao <strong>valor das mensalidades efetivamente pagas pela loja nos 12 meses anteriores ao fato</strong>. As partes reconhecem que esse limite foi considerado no preço dos planos, que é contrato entre empresas e que a alocação de riscos é equilibrada (arts. 421 e 421-A do Código Civil).</li>
        <li>Nada nestes termos afasta a responsabilidade por dolo ou culpa grave, nem direitos que a lei não permite afastar.</li>
      </ol>

      <h2 id="indenizacao">13. Ressarcimento ao {nome}</h2>
      <p>Se o {nome} for cobrado, processado, multado ou condenado por algo que é responsabilidade da loja (itens 8 e 9), como reclamação de consumidor sobre produto ou entrega, autuação de Procon ou vigilância sanitária, uso indevido de marca ou foto, ou violação destes termos ou da lei, a loja deve ressarcir integralmente os valores pagos, inclusive custas e honorários de advogado, e pode ser chamada ao processo.</p>

      <h2 id="propriedade">14. Propriedade intelectual</h2>
      <ol>
        <li>O software, o código, a marca {nome}, o layout, os textos e os materiais da plataforma pertencem ao {nome} e são protegidos pelas Leis 9.609/1998 (software), 9.279/1996 (marcas) e 9.610/1998 (direitos autorais). A assinatura não transfere nenhum desses direitos.</li>
        <li>O conteúdo da loja continua sendo dela. A loja autoriza o {nome} a guardar, processar e exibir esse conteúdo só para prestar o serviço, enquanto durar a assinatura. A loja garante que tem os direitos sobre fotos, marcas e textos que publica.</li>
        <li>Sugestões de melhoria enviadas pela loja podem ser usadas pelo {nome} sem obrigação de pagamento.</li>
      </ol>

      <h2 id="dados">15. Dados pessoais e privacidade</h2>
      <ol>
        <li>O tratamento de dados pessoais segue a Lei Geral de Proteção de Dados (Lei 13.709/2018) e a <Link href="/privacidade" className="underline">política de privacidade</Link>, que faz parte destes termos.</li>
        <li>Para os dados das contas (titular e funcionários), o {nome} é <strong>controlador</strong>. Para os dados dos consumidores que fazem pedidos, <strong>a loja é a controladora</strong> e o {nome} é <strong>operador</strong> (art. 5º, VI e VII, e art. 39 da LGPD).</li>
        <li>Como operador, o {nome} trata os dados dos consumidores só para prestar o serviço e conforme as instruções da loja dadas pela própria plataforma; não vende esses dados, não os usa para outras finalidades e não os usa para treinar inteligência artificial; mantém medidas de segurança; usa fornecedores (suboperadores) listados na política de privacidade; avisa a loja sobre incidente de segurança que possa afetar os clientes dela; e, ao fim do contrato, apaga ou anonimiza os dados conforme o item 7.4, salvo obrigação legal.</li>
        <li>Como controladora, a loja garante que tem base legal para os dados dos seus clientes, informa seus clientes sobre o uso dos dados (a plataforma oferece uma página de privacidade por loja) e responde aos pedidos deles, com ferramentas que a plataforma oferece.</li>
        <li>Guardamos os registros de acesso à plataforma (data, hora e IP) pelo prazo mínimo de 6 meses, como exige o art. 15 do Marco Civil da Internet (Lei 12.965/2014).</li>
      </ol>

      <h2 id="suspensao">16. Suspensão e encerramento pelo {nome}</h2>
      <ol>
        <li>Podemos suspender ou encerrar a conta, com aviso e prazo para regularizar, em caso de descumprimento destes termos ou de inadimplência (item 6.7).</li>
        <li>Em casos graves podemos suspender na hora, sem aviso prévio: fraude, uso proibido (item 9), risco à segurança da plataforma ou de terceiros, ou ordem de autoridade.</li>
        <li>Toda suspensão fica registrada com o motivo. A suspensão não apaga valores devidos.</li>
      </ol>

      <h2 id="comunicacoes">17. Comunicações</h2>
      <p>Avisos são enviados pelo e-mail do cadastro, pelo painel ou pelo WhatsApp informado, e são considerados recebidos no envio. A loja deve manter esses contatos atualizados.</p>

      <h2 id="provas">18. Registros como prova</h2>
      <p>Os registros eletrônicos da plataforma (aceites, acessos, pedidos, alterações, mensagens e auditoria) são guardados com data e hora e valem como prova dos atos praticados, nos termos do art. 225 do Código Civil e dos arts. 369 e 411 do Código de Processo Civil.</p>

      <h2 id="mudancas">19. Mudanças nestes termos</h2>
      <p>Mudanças relevantes são avisadas com pelo menos 30 dias de antecedência pelo e-mail e pelo painel, e o painel pede um novo aceite. Quem não concordar pode cancelar sem multa antes da mudança valer. Ajustes exigidos por lei ou por autoridade podem valer de imediato. A versão e a data ficam no topo desta página.</p>

      <h2 id="conflitos">20. Como resolver problemas</h2>
      <p>Antes de qualquer ação judicial, a parte deve enviar uma reclamação por escrito aos canais do item 1 e dar 30 dias para uma solução amigável. Isso não impede medidas urgentes nem o acesso à Justiça.</p>

      <h2 id="foro">21. Lei aplicável e foro</h2>
      <p>Estes termos seguem as leis do Brasil. Fica eleito o foro {foro}, local da sede do {nome}, para resolver qualquer questão sobre estes termos, nos termos do art. 63 do Código de Processo Civil, com a redação da Lei 14.879/2024. Se a relação for de consumo, o consumidor pode propor a ação no próprio domicílio.</p>

      <h2 id="gerais">22. Disposições gerais</h2>
      <ol>
        <li>Se alguma cláusula for considerada inválida, as demais continuam valendo (art. 184 do Código Civil).</li>
        <li>Deixar de exigir um direito em algum momento não significa renunciar a ele.</li>
        <li>Estes termos não criam sociedade, representação, franquia nem vínculo de emprego entre as partes.</li>
        <li>O {nome} pode transferir este contrato em caso de reorganização, venda ou fusão da empresa, mantidas as condições.</li>
        <li>Estes termos, a política de privacidade e as condições do plano mostradas no painel formam o acordo completo entre as partes.</li>
      </ol>

      <h2 id="consumidores">23. Para quem faz pedidos nas lojas</h2>
      <p>Se você é cliente de uma loja e fez um pedido pelo cardápio dela: a venda é entre você e a loja. Dúvidas sobre produto, preço, entrega, pagamento, troca ou reembolso devem ser tratadas com a loja, pelos contatos do cardápio. Sobre os seus dados, veja a página “Seus dados e privacidade” no cardápio da loja e a nossa <Link href="/privacidade" className="underline">política de privacidade</Link>.</p>
    </LegalDoc>
  );
}
