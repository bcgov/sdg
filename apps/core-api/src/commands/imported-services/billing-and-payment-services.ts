import { ORGANIZATIONS } from './organizations.js';
import type { ImportedService } from './types.js';

export const billingAndPaymentServices: ImportedService = {
  id: 'f56d3068-60e7-4720-b61e-09923f6dee03',
  content: {
    name: { en: 'Billing & Payment Services' },
    description: {
      en: 'Pay and manage bills from Revenue Services of BC in one place. You can pay invoices for:\n- ambulance services\n- overdue B.C. student loans\n- overdue court fines\n- employment and assistance repayments\n- Fair PharmaCare\n- the international student health fee\n- Medical Services Plan (MSP) premiums\n\nYou need to sign up or log in to pay. You can save your account numbers, track your payments and switch to emailed bills. Automatic payments can be set up online for the international student health fee.\n\nA payment can take up to 3 business days to show in your balance. Pay 3 to 5 days before the due date so it arrives on time. If you cannot pay the full amount, call to discuss a payment plan.',
    },
    hasCompetentAuthority: [ORGANIZATIONS.ministryOfFinance],
    addressee: ['everyone'],
    spatial: ['british-columbia'],
    hasChannel: [
      {
        type: 'online',
        description: { en: 'Log in or sign up to pay and manage your bills.' },
        sdg: { accessURL: 'https://billing-and-payment.revenueservicesbc.gov.bc.ca/group/guest/home' },
      },
      {
        type: 'online',
        description: { en: 'See other ways to pay, such as through your bank.' },
        sdg: {
          accessURL:
            'https://www2.gov.bc.ca/gov/content/taxes/receivables-management-office/payment-options-individuals',
        },
      },
      {
        type: 'phone',
        description: {
          en: 'Pay by credit card with your account number. Ambulance: 1-844-248-6633. Court fines: 1-844-248-6634. Employment and assistance: 1-844-248-6632. Fair PharmaCare: 1-844-248-6631. International student health fee: 1-877-383-0016. MSP: 1-877-405-4909.',
        },
        openingHours: {
          en: 'Payments: 24 hours a day, 7 days a week. Agents: Monday to Friday, 8:30 am to 4:30 pm Pacific time.',
        },
      },
    ],
    holdsRequirement: [
      {
        type: 'other',
        description: {
          en: 'You must have a Revenue Services of BC account number. It starts with X and is on your invoice. MSP group plan accounts that start with X34 cannot be paid here.',
        },
      },
      {
        type: 'other',
        description: {
          en: 'For a student loan or court fine, use this service only if it is overdue. Court fines come here once they are at least 30 days past due.',
        },
      },
      {
        type: 'other',
        description: {
          en: "You can pay someone else's bill. The name on your card does not need to match the name on the invoice.",
        },
      },
      {
        type: 'age',
        description: { en: 'If you are under 19, a parent or guardian must agree to the terms of use for you.' },
      },
    ],
    hasInputType: [
      {
        description: { en: 'Your account number is at the top. It starts with X and has 12 characters.' },
        sdg: { customName: { en: 'Your invoice' } },
      },
      {
        description: {
          en: 'You can use American Express, Mastercard, Visa, Debit Mastercard or Visa Debit. Interac and bank debit cards are not accepted.',
        },
        sdg: { customName: { en: 'Credit or debit card' } },
      },
      {
        description: { en: 'To sign up and log in, unless you use the BC Services Card app.' },
        sdg: { customName: { en: 'Email address and password' } },
      },
      {
        description: {
          en: 'Another way to log in. You need a card with a photo and the app set up on a mobile device.',
        },
        sdg: { customName: { en: 'BC Services Card app' } },
      },
    ],
    produces: [
      {
        type: 'record-or-document',
        name: { en: 'Payment history' },
        description: { en: 'A record of the payments you made on the site while logged in.' },
      },
    ],
    contactPoint: [
      {
        hasTelephone: '1-866-329-9899',
        hasEmail: 'RevenueServicesBC@gov.bc.ca',
        contactPage: 'https://billing-and-payment.revenueservicesbc.gov.bc.ca/contact-us',
        openingHours: { en: 'Monday to Friday, 8:30 am to 4:30 pm Pacific time.' },
      },
    ],
    sdg: {
      answers: {
        holdsRequirement: 'listed',
        hasInputType: 'listed',
        hasCost: 'none',
      },
    },
  },
};
