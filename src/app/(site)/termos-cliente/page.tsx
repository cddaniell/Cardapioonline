import type { Metadata } from 'next';
import Link from 'next/link';
import { getBrand, getCompany } from '@/server/settings';
import { formatDocument } from '@/lib/cpf';
import { CUSTOMER_TERMS_UPDATED_LABEL, CUSTOMER_TERMS_VERSION } from '@/lib/legal';
import { Highlight, LegalDoc } from '@/components/legal/doc';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Termos de uso do cliente' };

export default async function CustomerTermsPage() {
  const [brand, company] = await Promise.all([getBrand(), getCompany()]);
  const nome = brand.nome;
  const empresa = company.razaoSocial ?? nome;
  const doc = company.cnpj ? `${company.cnpj.length === 14 ? 'CNPJ' : 'CPF'} ${formatDocument(company.cnpj)}` : null;
  const contato = brand.emailSuporte;
  const privacidade = company.emailPrivacidade ?? brand.emailSuporte;

  return (
    <LegalDoc title="Termos de uso do cliente" updated={CUSTOMER_TERMS_UPDATED_LABEL} version={CUSTOMER_TERMS_VERSION}>
      <Highlight>
        <p><strong>Leia com atenção.</strong> Para fazer pedidos pelos cardápios online do {nome} é preciso criar uma conta de cliente e marcar a caixa que diz que você tem 18 anos ou mais e aceita estes termos e a <Link href="/privacidade" className="underline">política de privacidade</Link>. Sem esse aceite, a conta não é criada e o pedido não é enviado.</p>
        <p className="mt-2"><strong>Resumo em linguagem simples</strong> (não substitui o texto completo): o {nome} é a tecnologia que leva o seu pedido até a loja. Quem vende, prepara, entrega, cobra e responde pelos produtos é a loja. Use seus dados verdadeiros. Pedido falso, trote, comprovante falso, golpe e calote levam ao bloqueio da conta e podem ser comunicados à polícia. Guardamos o registro do seu aceite e dos seus pedidos como prova. Seus direitos de consumidor continuam garantidos.</p>
      </Highlight>

      <h2 id="quem-somos">1. Quem somos</h2>
      <p>A plataforma {nome} é oferecida por <strong>{empresa}</strong>{doc ? `, inscrita no ${doc}` : ''}{company.endereco ? `, com sede em ${company.endereco}` : ''} (“{nome}”, “nós”). Contato: {contato ? <a className="underline" href={`mailto:${contato}`}>{contato}</a> : 'pelos canais do rodapé do site'}. Dados pessoais: {privacidade ? <a className="underline" href={`mailto:${privacidade}`}>{privacidade}</a> : 'pelos mesmos canais'}.</p>

      <h2 id="papel">2. O papel de cada um</h2>
      <ul>
        <li><strong>A loja</strong> (lanchonete, pizzaria, restaurante etc.) é quem vende. Ela define cardápio, preços, fotos, descrições, ingredientes, taxas de entrega, prazos, horários, formas de pagamento, cupons e promoções, e responde pelo preparo, pela qualidade, pela higiene, pela entrega, pela nota fiscal e pelo atendimento.</li>
        <li><strong>O {nome}</strong> fornece a tecnologia: o cardápio online, a conta de cliente, o envio do pedido para a loja e o acompanhamento. Não somos restaurante, não preparamos nem entregamos alimentos, não somos marketplace nem intermediário de pagamento, e não recebemos o valor dos pedidos.</li>
        <li><strong>Você</strong>, cliente, faz o pedido diretamente com a loja e paga diretamente para ela (na entrega, na retirada ou pelo Pix da própria loja).</li>
      </ul>
      <p>Informações sobre alergias, ingredientes, restrições alimentares e validade são de responsabilidade da loja. Em caso de dúvida ou alergia, fale com a loja antes de pedir.</p>

      <h2 id="conta">3. Sua conta</h2>
      <ul>
        <li>A conta é pessoal e intransferível. Você precisa ter <strong>18 anos ou mais</strong> e informar nome, e-mail e telefone verdadeiros e seus.</li>
        <li>Guarde sua senha em segredo. Tudo o que for feito com sua conta é considerado feito por você, até que você nos avise de uso indevido.</li>
        <li>Uma pessoa não pode criar contas em série, usar dados de outra pessoa ou criar conta para fugir de um bloqueio.</li>
        <li>Você pode excluir a conta quando quiser em “Minha conta”. Os pedidos já feitos continuam com as lojas, que precisam deles por obrigação legal e para defesa (veja a política de privacidade).</li>
      </ul>

      <h2 id="pedido">4. Como funciona o pedido</h2>
      <ul>
        <li>Ao tocar em enviar, você faz uma <strong>proposta de compra</strong> à loja com os itens, o endereço, a forma de pagamento e o total mostrados na tela. O pedido só vale depois que a loja confirma. A loja pode recusar ou cancelar (por exemplo: falta de ingrediente, fora da área de entrega, suspeita de fraude), avisando você.</li>
        <li>Preços e total são sempre recalculados no servidor com o cardápio da loja. Se algo mudou, o pedido não é enviado e você revisa o carrinho.</li>
        <li>Prazos de entrega são estimativas da loja e podem variar (trânsito, clima, movimento).</li>
        <li>Confira endereço, ponto no mapa, telefone e itens antes de enviar. Erro nos dados informados por você é de sua responsabilidade.</li>
        <li>Cancelamento, troca, reembolso e reclamação sobre o produto ou a entrega são tratados diretamente com a loja, nos termos do Código de Defesa do Consumidor. O {nome} ajuda a encaminhar o contato quando possível.</li>
        <li>Pix pelo celular é cobrado pela conta da própria loja no provedor de pagamento. Devoluções de Pix são feitas pela loja.</li>
      </ul>

      <h2 id="proibido">5. O que é proibido</h2>
      <p>É proibido, e leva ao bloqueio imediato da conta, sem prejuízo de comunicação às autoridades e de cobrança dos prejuízos:</p>
      <ul>
        <li>Fazer pedido falso, trote, pedido sem intenção de pagar ou receber, ou mandar a entrega para endereço inexistente ou de terceiro sem autorização.</li>
        <li>Usar comprovante de pagamento falso ou adulterado, Pix agendado e cancelado, cartão ou conta de outra pessoa, ou qualquer outro golpe de pagamento.</li>
        <li>Receber o pedido e não pagar (calote), ou contestar pagamento de pedido recebido de má-fé.</li>
        <li>Abrir reclamação, avaliação ou pedido de reembolso sabendo que é falso, para tirar vantagem.</li>
        <li>Usar cupom, desconto ou programa de fidelidade de forma abusiva: criar várias contas, usar robôs, compartilhar código restrito ou explorar erro de cálculo.</li>
        <li>Explorar falhas, erros ou vulnerabilidades do sistema; tentar burlar limites, travas, preços ou verificações; acessar dados de outras pessoas; testar invasão sem autorização escrita; sobrecarregar o site; usar robôs ou programas para fazer pedidos ou copiar dados.</li>
        <li>Ofender, ameaçar, assediar ou discriminar funcionários e entregadores da loja, ou enviar conteúdo ilegal nas observações e avaliações.</li>
      </ul>
      <p>Esses atos podem configurar crimes, como estelionato (art. 171 do Código Penal), falsa identidade (art. 307), invasão de dispositivo informático (art. 154-A) e comunicação falsa de crime (art. 340), além de dever de indenizar (arts. 186 e 927 do Código Civil).</p>

      <h2 id="falhas">6. Encontrou um erro? Avise e não use</h2>
      <p>Se você notar preço claramente errado (por exemplo, um produto por R$ 0,01), desconto que não deveria existir, falha de segurança ou qualquer comportamento estranho, não use e avise a loja ou o {nome}. Vantagem obtida com erro evidente do sistema ou da loja não gera direito: a loja pode cancelar o pedido e devolver o que foi pago, e o uso de má-fé leva ao bloqueio da conta (arts. 113, 187 e 422 do Código Civil). Quem avisa de boa-fé não é punido.</p>

      <h2 id="antifraude">7. Prevenção de fraude</h2>
      <ul>
        <li>Para proteger as lojas e os clientes honestos, usamos travas automáticas: limite de pedidos em andamento por conta em cada loja, limite de tentativas por conta, por telefone e por endereço de internet (IP), e conferência de todos os valores no servidor.</li>
        <li>A loja pode <strong>bloquear sua conta</strong> para pedidos nela em caso de trote, calote, golpe ou abuso, registrando o motivo. O {nome} pode bloquear a conta em toda a plataforma nos mesmos casos ou por ordem de autoridade.</li>
        <li>Guardamos registros de acesso (data, hora e IP) por pelo menos 6 meses, como manda o Marco Civil da Internet (art. 15), e podemos entregá-los às autoridades mediante ordem judicial ou requisição legal, inclusive para identificar autores de fraude.</li>
      </ul>

      <h2 id="provas">8. Registros eletrônicos valem como prova</h2>
      <p>Você concorda que o registro do seu aceite (versão destes termos, data, hora, IP e navegador), os dados dos pedidos, o histórico de etapas e as mensagens trocadas pela plataforma, guardados nos nossos sistemas, valem como prova do que foi feito, nos termos do art. 10, § 2º, da MP 2.200-2/2001 e dos arts. 369 e 441 do Código de Processo Civil.</p>

      <h2 id="responsabilidade">9. Limites da nossa responsabilidade</h2>
      <ul>
        <li>Como fornecedor da tecnologia, respondemos pelo funcionamento da plataforma, nos termos da lei. Não respondemos por atos da loja (produto, preço, preparo, entrega, atendimento, cobrança, nota fiscal), do entregador ou de terceiros, nem por informações erradas que você informou.</li>
        <li>A plataforma pode ficar fora do ar por manutenção, falha de internet, de energia ou de fornecedores. Nesses casos, faça o pedido diretamente com a loja.</li>
        <li>Nada nestes termos tira direitos que o Código de Defesa do Consumidor garante a você. Se alguma regra for considerada abusiva, ela deixa de valer só naquele ponto, e o resto continua válido.</li>
      </ul>

      <h2 id="dados">10. Seus dados</h2>
      <p>O {nome} trata os dados da sua conta (nome, e-mail, telefone, senha protegida e registros de acesso) como controlador. Os dados do pedido (nome, telefone, endereço, itens) são enviados para a loja escolhida, que passa a ser responsável por eles para atender, entregar, emitir nota e cumprir a lei. Detalhes, prazos de guarda e como exercer seus direitos (acesso, correção, exclusão etc.) estão na <Link href="/privacidade" className="underline">política de privacidade</Link>.</p>

      <h2 id="avaliacoes">11. Avaliações e observações</h2>
      <p>Avaliações e observações devem ser verdadeiras e respeitosas. Podemos remover conteúdo ofensivo, falso, ilegal ou com dados pessoais de terceiros. Você continua responsável pelo que escreveu.</p>

      <h2 id="mudancas">12. Mudanças nestes termos</h2>
      <p>Podemos atualizar estes termos. Quando a mudança for relevante, trocamos a versão e você precisa aceitar de novo antes do próximo pedido. Se não concordar, basta não aceitar e excluir sua conta.</p>

      <h2 id="conflitos">13. Resolução de problemas e foro</h2>
      <p>Antes de qualquer medida judicial, fale com a loja e com o {nome} pelos canais acima: a maioria dos problemas se resolve rápido. Você também pode usar o <a className="underline" href="https://www.consumidor.gov.br" target="_blank" rel="noreferrer">consumidor.gov.br</a> e o Procon. Para o consumidor, vale o foro do seu domicílio (art. 101, I, do CDC). Aplica-se a lei brasileira.</p>
    </LegalDoc>
  );
}
