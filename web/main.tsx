import {createRoot} from 'react-dom/client';
import Home from '../app/page';
import '../app/globals.css';

const root = createRoot(document.getElementById('root')!);
if (new URLSearchParams(location.search).get('diagnostics') === '1') {
  import('../app/phone-test').then(({PhoneTest, probe}) => {
    root.render(<><Home probe={probe}/><PhoneTest/></>);
  }).catch(error => {
    console.error('Phone diagnostics unavailable', error);
    root.render(<><Home/><p role="alert" style={{position:'fixed',top:0}}>Phone diagnostics unavailable</p></>);
  });
} else {
  root.render(<Home/>);
}
