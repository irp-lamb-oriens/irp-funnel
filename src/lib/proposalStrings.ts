/**
 * The fixed texts of the proposal a client reads on the status page, in each
 * language. `satisfies` makes a missing or misspelled Spanish text a type error.
 */
import type { Language } from './proposalTranslation.ts';

/** A sentence with one emphasised or linked stretch in the middle. */
interface SplitSentence {
  before: string;
  highlight: string;
  after: string;
}

const en = {
  languageLabel: 'Language',
  translatedNote: '',
  quoteTab: 'Quote',

  letterGreeting: (name: string) => `Dear ${name},`,
  letterThanks: 'Thank you for considering our service proposal!',
  letterAbout:
    'This document describes the overall investment and other important considerations for your International Move Project based on the information you provided during the consultation call.',
  letterActionLabel: 'Action Required:',
  letterAction: {
    before: ' The final quote will include only the services marked on this document; please scroll down to the ',
    highlight: 'PROJECT INVESTMENT',
    after: ' section and mark/unmark accordingly; after this, proceed to book the service.',
  } as SplitSentence,
  letterQuestions: 'Please let us know if you have any questions about the project investment, customs process, or logistics.',
  letterSignoff: 'Sincerely,',

  service: 'Service',
  amount: 'Amount',
  total: 'Total',
  selectedTotal: 'Selected total',
  optional: 'Optional',
  requiredService: 'Required service — always included',
  optionalHint: { before: "☑ Check the services you'd like to include. ", highlight: 'Required', after: ' services are always included.' } as SplitSentence,
  optionalToggle: (selected: boolean) => `Optional service — click to ${selected ? 'remove' : 'add'}`,
  toggleService: (selected: boolean, service: string) => `${selected ? 'Remove' : 'Add'} ${service}`,
  aboutService: 'About this service',
  preparingSummary: '✨ Preparing your personalized summary…',
  pricingPlaceholder: '💰 Pricing will appear here once your quote is prepared.',

  includedAlways: 'Included in every quote',
  choosePackage: 'Choose your package',
  yourPackage: 'Your package',
  addOns: 'Optional add-ons',

  loadingQuote: 'Loading quote...',
  loadFailed: 'We couldn’t load your quote just now. Please try again.',
  tryAgain: 'Try again',
  untitledQuote: 'Quote',
  acceptedBadge: '✓ Accepted',
  pendingBadge: 'Pending acceptance',

  acceptIntroStart: { before: 'To accept, type your ', highlight: 'full legal name', after: ' and tick the box below. Accepting is a ' } as SplitSentence,
  acceptIntroEnd: { before: '', highlight: 'legally binding agreement', after: '.' } as SplitSentence,
  namePlaceholder: 'Write Your Full Legal Name Here',
  consent: {
    before: 'I confirm I am the named client and I have read and agree to the ',
    highlight: 'binding Quote Acceptance Terms',
    after: '. Typing my name and ticking this box is my electronic signature.',
  } as SplitSentence,
  processing: 'Processing...',
  acceptButton: '✅ Accept quote',
  acceptedTitle: 'Quote accepted!',
  acceptedNext: { before: 'Your agreement is signed. One step left — ', highlight: 'reserve your move below', after: '.' } as SplitSentence,

  nameRequired: 'Please type your full legal name to accept.',
  consentRequired: 'Please tick the box to confirm you agree to the binding Quote Acceptance Terms.',
  packageRequired: 'Please choose a package to continue.',
  acceptFailed: 'Error accepting quote.',
  contactCannotAccept: (client: string) => `You can review this proposal. Only ${client} can accept it, from their own sign-in.`,
};

export type ProposalStrings = typeof en;

const es = {
  languageLabel: 'Idioma',
  translatedNote: 'Esta propuesta fue traducida del inglés. Con el botón EN puede ver el original.',
  quoteTab: 'Cotización',

  letterGreeting: (name: string) => `Estimado/a ${name}:`,
  letterThanks: '¡Gracias por considerar nuestra propuesta de servicio!',
  letterAbout:
    'Este documento describe la inversión total y otras consideraciones importantes para su proyecto de mudanza internacional, según la información que nos dio en la llamada de consulta.',
  letterActionLabel: 'Acción requerida:',
  letterAction: {
    before: ' La cotización final incluirá solo los servicios marcados en este documento; baje hasta la sección ',
    highlight: 'INVERSIÓN DEL PROYECTO',
    after: ', marque o desmarque los servicios según corresponda y luego proceda a reservar el servicio.',
  },
  letterQuestions: 'Cuéntenos si tiene alguna pregunta sobre la inversión del proyecto, el proceso de aduanas o la logística.',
  letterSignoff: 'Atentamente,',

  service: 'Servicio',
  amount: 'Monto',
  total: 'Total',
  selectedTotal: 'Total seleccionado',
  optional: 'Opcional',
  requiredService: 'Servicio obligatorio: siempre incluido',
  optionalHint: { before: '☑ Marque los servicios que desea incluir. Los servicios ', highlight: 'obligatorios', after: ' siempre están incluidos.' },
  optionalToggle: (selected: boolean) => `Servicio opcional: haga clic para ${selected ? 'quitarlo' : 'agregarlo'}`,
  toggleService: (selected: boolean, service: string) => `${selected ? 'Quitar' : 'Agregar'} ${service}`,
  aboutService: 'Sobre este servicio',
  preparingSummary: '✨ Preparando su resumen personalizado…',
  pricingPlaceholder: '💰 Los precios aparecerán aquí cuando su cotización esté lista.',

  includedAlways: 'Incluido en todas las opciones',
  choosePackage: 'Elija su paquete',
  yourPackage: 'Su paquete',
  addOns: 'Complementos opcionales',

  loadingQuote: 'Cargando cotización...',
  loadFailed: 'No pudimos cargar su cotización en este momento. Inténtelo de nuevo.',
  tryAgain: 'Intentar de nuevo',
  untitledQuote: 'Cotización',
  acceptedBadge: '✓ Aceptada',
  pendingBadge: 'Pendiente de aceptación',

  acceptIntroStart: { before: 'Para aceptar, escriba su ', highlight: 'nombre legal completo', after: ' y marque la casilla de abajo. Aceptar es un ' },
  acceptIntroEnd: { before: '', highlight: 'acuerdo legalmente vinculante', after: '.' },
  namePlaceholder: 'Escriba aquí su nombre legal completo',
  consent: {
    before: 'Confirmo que soy el cliente indicado y que he leído y acepto los ',
    highlight: 'Términos de Aceptación de la Cotización, que son vinculantes (en inglés)',
    after: '. Escribir mi nombre y marcar esta casilla es mi firma electrónica.',
  },
  processing: 'Procesando...',
  acceptButton: '✅ Aceptar cotización',
  acceptedTitle: '¡Cotización aceptada!',
  acceptedNext: { before: 'Su acuerdo quedó firmado. Falta un paso: ', highlight: 'reserve su mudanza más abajo', after: '.' },

  nameRequired: 'Escriba su nombre legal completo para aceptar.',
  consentRequired: 'Marque la casilla para confirmar que acepta los Términos de Aceptación de la Cotización, que son vinculantes.',
  packageRequired: 'Elija un paquete para continuar.',
  acceptFailed: 'No se pudo aceptar la cotización.',
  contactCannotAccept: (client: string) => `Puede revisar esta propuesta. Solo ${client} puede aceptarla, desde su propio acceso.`,
} satisfies ProposalStrings;

export const PROPOSAL_STRINGS: Record<Language, ProposalStrings> = { en, es };
