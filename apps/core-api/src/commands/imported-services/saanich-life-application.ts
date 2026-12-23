import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const saanichLifeApplication: ImportedService = {
  id: 'c6637b93-bf93-41f0-acd6-607f8759f07b',
  content: {
    name: { en: 'Saanich LIFE Application' },
    description: {
      en: "Leisure Involvement for Everyone (L.I.F.E.) helps Saanich residents with low incomes use recreation centres and programs. One application can cover your family, and approval lasts two years.\n\nYou choose one of two options:\n- free drop-in visits at Saanich recreation centres, 52 free drop-in visits a year at other Greater Victoria centres that take part, and a grant toward registered programs\n- half off a one-year regional recreation pass\n\nApplications usually take 5 business days to review. Apply at least 5 days before you want to register for a program, because the grant can take that long to show on your account.\n\nIf you live in another Greater Victoria municipality, apply through that municipality's program.",
    },
    hasCompetentAuthority: [ORGANIZATIONS.districtOfSaanich],
    addressee: ['everyone'],
    spatial: ['vancouver-island-and-coast'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Apply online and upload your documents.' },
        sdg: { accessURL: 'https://digital.saanich.ca/life/' },
      },
      {
        type: 'online',
        description: { en: 'Read about the benefits, income limits and documents.' },
        sdg: {
          accessURL:
            'https://www.saanich.ca/EN/main/parks-recreation-community/community-services/financial-assistance/financial-assistance.html',
        },
      },
      {
        type: 'in-person',
        description: {
          en: 'Bring your documents to any Saanich recreation centre. Staff look at them but do not keep copies. There is no paper application form.',
        },
        sdg: { accessURL: 'https://www.saanich.ca/EN/main/parks-recreation-community/recreation/facilities.html' },
      },
    ],
    holdsRequirement: [
      {
        type: 'residency',
        description: { en: 'You must live in the District of Saanich.' },
      },
      {
        type: 'income',
        description: {
          en: "Your household's total income before taxes must be at or below the limit for your family size. Income from everyone 19 or older counts. Limits for 2027 applications: 1 person $30,224; 2 people $38,520; 3 people $47,357; 4 people $56,160; 5 people $63,695; 6 people $71,840; 7 or more $79,981. Limits are set each year.",
        },
      },
      {
        type: 'income',
        description: {
          en: "If your tax information doesn't show your current income, for example after an illness or job loss, you may still qualify with an adjudicator form. Email financialassistance@saanich.ca to get one.",
        },
      },
      {
        type: 'citizenship-or-immigration-status',
        description: {
          en: 'If you are a refugee, or came under the Canada-Ukraine emergency travel program in the last year, you can apply with your landing papers.',
        },
      },
      {
        type: 'other',
        description: {
          en: "Youth in a local school who don't have a parent or guardian to help them apply can ask a school administrator, teacher or counsellor to fill out a youth application form.",
        },
      },
      {
        type: 'other',
        description: {
          en: 'If none of these fit but you live in Saanich, email financialassistance@saanich.ca to ask about your options.',
        },
      },
    ],
    hasInputType: [
      {
        type: 'proof-of-address',
        description: {
          en: "One for the whole family: a utility or phone bill from the last three months, a signed rental agreement, or a current driver's licence or BC identification card.",
        },
      },
      {
        type: 'proof-of-income',
        description: {
          en: 'A CRA Proof of Income Statement. Bring the most recent statement for everyone in the household who is 19 or older, even if they will not use the program.',
        },
      },
      {
        description: {
          en: 'Newcomers without a Proof of Income Statement can use these instead. They must show you landed within one year of applying.',
        },
        sdg: { customName: { en: 'Landing papers' } },
      },
      {
        description: {
          en: "Only if your Proof of Income Statement doesn't match your current income. A supporting person or organization fills it out.",
        },
        sdg: { customName: { en: 'Adjudicator form' } },
      },
    ],
    hasCost: [
      {
        description: {
          en: 'Option 1: drop-in visits at Saanich recreation centres are free. You pay program costs that your grant does not cover.',
        },
      },
      {
        description: { en: 'Option 2: you pay half the regular price of an annual regional pass.' },
      },
      {
        hasValue: 10,
        description: { en: 'To replace a lost pass.' },
      },
    ],
    produces: [
      {
        type: 'payment-or-benefit',
        name: { en: 'L.I.F.E. pass' },
        description: { en: 'Good for two years. Show it when you visit a recreation centre.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '250-475-5422',
        hasEmail: 'financialassistance@saanich.ca',
        contactPage:
          'https://www.saanich.ca/EN/main/parks-recreation-community/community-services/financial-assistance/financial-assistance.html',
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'listed',
      },
    },
  },
};
