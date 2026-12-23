// Zichtbare schermhoogte. Op iPhone/Safari is 100vh hoger dan wat je ziet
// (de adresbalk telt mee), waardoor de pagina een stukje kan scrollen en de
// zoek-/datumbalk onder de header verdwijnt. 100dvh = werkelijk zichtbare hoogte;
// oudere browsers zonder dvh-ondersteuning vallen terug op 100vh.
export const SCHERMHOOGTE =
  typeof CSS !== 'undefined' && CSS.supports?.('height', '100dvh') ? '100dvh' : '100vh'
