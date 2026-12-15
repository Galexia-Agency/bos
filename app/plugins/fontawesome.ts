import { library } from '@fortawesome/fontawesome-svg-core'
import { faDigitalOcean, faFacebookF, faGithub, faGoogleDrive, faPhp } from '@fortawesome/free-brands-svg-icons'
import {
  faAddressCard, faAngleRight, faBars, faBoxArchive, faCalculator, faCalendarDays, faChartSimple, faCloud, faDisplay, faEllipsis,
  faEnvelope, faGrip, faListCheck, faPenToSquare, faPhone, faPlus, faRightToBracket, faRotate, faSortDown, faSortUp, faTrashCan, faUser
} from '@fortawesome/free-solid-svg-icons'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'

library.add(
  faAddressCard, faAngleRight, faBars, faBoxArchive, faCalculator, faCalendarDays, faChartSimple, faCloud, faDisplay, faEllipsis,
  faEnvelope, faGrip, faListCheck, faPenToSquare, faPhone, faPlus, faRightToBracket, faRotate, faSortDown, faSortUp, faTrashCan, faUser,
  faDigitalOcean, faFacebookF, faGithub, faGoogleDrive, faPhp
)

export default defineNuxtPlugin(app => {
  app.vueApp.component('FontAwesomeIcon', FontAwesomeIcon)
})
