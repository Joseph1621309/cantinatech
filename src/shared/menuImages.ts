// Imagens oficiais do cardÃ¡pio (extraÃ­das de cardapio_completo_com_imagens.pdf).
// Chave = nome exato do produto (products.name); valor = URL servida pelo Vite.
export const MENU_ITEM_IMAGES: Record<string, string> = {
  'PF Bife Acebolado da Casa': '/src/assets/images/menu/01-pf-bife-acebolado-da-casa.jpg',
  'PF Clássico de Frango Grelhado': '/src/assets/images/menu/02-pf-classico-de-frango-grelhado.jpg',
  'Almôndegas ao Sugo com Purê e Arroz': '/src/assets/images/menu/03-almondegas-ao-sugo-com-pure-e-arroz.jpg',
  'PF Carne de Panela com Legumes': '/src/assets/images/menu/04-pf-carne-de-panela-com-legumes.jpg',
  'PF Filé de Frango Empanado': '/src/assets/images/menu/05-pf-file-de-frango-empanado.jpg',
  'Lasanha à Bolonhesa Gratinada': '/src/assets/images/menu/06-lasanha-a-bolonhesa-gratinada.jpg',
  'Lasanha de Frango ao Molho Branco': '/src/assets/images/menu/07-lasanha-de-frango-ao-molho-branco.jpg',
  'Macarrão ao Molho Branco com Brócolis': '/src/assets/images/menu/08-macarrao-ao-molho-branco-com-brocolis.jpg',
  'Macarrão à Bolonhesa': '/src/assets/images/menu/09-macarrao-a-bolonhesa.jpg',
  'Nhoque de Batata ao Sugo': '/src/assets/images/menu/10-nhoque-de-batata-ao-sugo.jpg',
  'Bife à Parmegiana com Arroz e Purê': '/src/assets/images/menu/11-bife-a-parmegiana-com-arroz-e-pure.jpg',
  'Feijoada Executiva da Casa': '/src/assets/images/menu/12-feijoada-executiva-da-casa.jpg',
  'Strogonoff de Frango': '/src/assets/images/menu/13-strogonoff-de-frango.jpg',
  'Escondidinho de Carne Seca': '/src/assets/images/menu/14-escondidinho-de-carne-seca.jpg',
  'Frango com Creme de Milho e Baião de Dois': '/src/assets/images/menu/15-frango-com-creme-de-milho-e-baiao-de-dois.jpg',
  'Strogonoff de Carne': '/src/assets/images/menu/16-strogonoff-de-carne.jpg',
  'Bowl Proteico de Frango e Quinoa': '/src/assets/images/menu/17-bowl-proteico-de-frango-e-quinoa.jpg',
  'Frango Grelhado com Legumes e Purê Leve': '/src/assets/images/menu/18-frango-grelhado-com-legumes-e-pure-leve.jpg',
  'Salada Completa Caesar da Cantina': '/src/assets/images/menu/19-salada-completa-caesar-da-cantina.jpg',
  'Lasanha de Legumes Grelhados': '/src/assets/images/menu/20-lasanha-de-legumes-grelhados.jpg',
  'Escondidinho Vegetariano de Legumes': '/src/assets/images/menu/21-escondidinho-vegetariano-de-legumes.jpg',
  'Omelete Especial de Ervas e Queijo': '/src/assets/images/menu/22-omelete-especial-de-ervas-e-queijo.jpg',
  'Filé de Peixe Grelhado com Purê e Arroz': '/src/assets/images/menu/23-file-de-peixe-grelhado-com-pure-e-arroz.jpg',
  'Filé de Peixe Empanado com Molho Tártaro': '/src/assets/images/menu/24-file-de-peixe-empanado-com-molho-tartaro.jpg',
  'Sopa Cremosa de Legumes com Ervas': '/src/assets/images/menu/25-sopa-cremosa-de-legumes-com-ervas.jpg',
  'X-Burger': '/src/assets/images/menu/26-x-burger.jpg',
  'X-Salada': '/src/assets/images/menu/27-x-salada.jpg',
  'Misto Quente': '/src/assets/images/menu/28-misto-quente.jpg',
  'Coxinha': '/src/assets/images/menu/29-coxinha.jpg',
  'Pão de Queijo': '/src/assets/images/menu/30-pao-de-queijo.jpg',
  'Suco Natural': '/src/assets/images/menu/31-suco-natural.jpg',
  'Refrigerante': '/src/assets/images/menu/32-refrigerante.jpg',
  'Água Mineral': '/src/assets/images/menu/33-agua-mineral.jpg',
  'Brownie': '/src/assets/images/menu/34-brownie.jpg',
  'Café': '/src/assets/images/menu/35-cafe.jpg',
  'Pudim de Leite Condensado': '/src/assets/images/menu/36-pudim-de-leite-condensado.jpg',
  'Salada de Frutas Fresca': '/src/assets/images/menu/37-salada-de-frutas-fresca.jpg',
  'Torta Holandesa': '/src/assets/images/menu/38-torta-holandesa.jpg',
  'Bolo de Cenoura com Cobertura de Chocolate': '/src/assets/images/menu/39-bolo-de-cenoura-com-cobertura-de-chocolate.jpg',
  'Mousse Cremoso de Maracujá': '/src/assets/images/menu/40-mousse-cremoso-de-maracuja.jpg',
};

// Galeria de fotos oferecida ao gerente ao cadastrar/editar pratos e destaques da semana.
export const DISH_GALLERY: Array<{ label: string; url: string }> = Object.entries(MENU_ITEM_IMAGES).map(
  ([label, url]) => ({ label, url })
);
