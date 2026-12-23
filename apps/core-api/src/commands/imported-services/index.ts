import { accessmyhealth } from './accessmyhealth.js';
import { bcParksDayUsePass } from './bc-parks-day-use-pass.js';
import { bcRegistries } from './bc-registries.js';
import { billingAndPaymentServices } from './billing-and-payment-services.js';
import { changeYourAddress } from './change-your-address.js';
import { courtServicesOnline } from './court-services-online.js';
import { craAccount } from './cra-account.js';
import { digitalBuildingPermit } from './digital-building-permit.js';
import { educationplannerbc } from './educationplannerbc.js';
import { evacueeRegistrationAndAssistance } from './evacuee-registration-and-assistance.js';
import { healthCareerAccessProgram } from './health-career-access-program.js';
import { healthGateway } from './health-gateway.js';
import { icbcOnlineServices } from './icbc-online-services.js';
import { islandHealthMyhealth } from './island-health-myhealth.js';
import { landTitleAndSurveyAuthority } from './land-title-and-survey-authority.js';
import { ministryOfEducationStudentAccess } from './ministry-of-education-student-access.js';
import { myBcHousing } from './my-bc-housing.js';
import { myServiceCanadaAccount } from './my-service-canada-account.js';
import { naturalResourcesPermitConnectService } from './natural-resources-permit-connect-service.js';
import { onlineEmploymentServices } from './online-employment-services.js';
import { personalFoiRequest } from './personal-foi-request.js';
import { pgtPrivateCommitteeOnlineService } from './pgt-private-committee-online-service.js';
import { pgtReferrals } from './pgt-referrals.js';
import { saanichLifeApplication } from './saanich-life-application.js';
import { servicebcBookAnAppointment } from './servicebc-book-an-appointment.js';
import { specialEventPermitsOnline } from './special-event-permits-online.js';
import { studentaidBc } from './studentaid-bc.js';
import type { ImportedService } from './types.js';
import { wild } from './wild.js';
import { worksafebc } from './worksafebc.js';

export type { ImportedService } from './types.js';

/**
 * The services the portal listed before staff could write guides (R31), filled in from official web pages. The pages, and
 * what a person still has to confirm, are in docs/runbooks/services-import-sources.md.
 */
export const IMPORTED_SERVICES: readonly ImportedService[] = [
  evacueeRegistrationAndAssistance,
  changeYourAddress,
  healthGateway,
  accessmyhealth,
  craAccount,
  myServiceCanadaAccount,
  studentaidBc,
  icbcOnlineServices,
  worksafebc,
  bcParksDayUsePass,
  wild,
  servicebcBookAnAppointment,
  bcRegistries,
  educationplannerbc,
  specialEventPermitsOnline,
  onlineEmploymentServices,
  myBcHousing,
  billingAndPaymentServices,
  landTitleAndSurveyAuthority,
  digitalBuildingPermit,
  naturalResourcesPermitConnectService,
  personalFoiRequest,
  islandHealthMyhealth,
  pgtPrivateCommitteeOnlineService,
  pgtReferrals,
  saanichLifeApplication,
  healthCareerAccessProgram,
  courtServicesOnline,
  ministryOfEducationStudentAccess,
];
