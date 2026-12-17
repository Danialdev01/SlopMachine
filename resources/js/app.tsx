import { createInertiaApp } from '@inertiajs/react'
import { createRoot } from 'react-dom/client'
import { Login } from './Identity'
import { Studio } from './Studio'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource-variable/manrope/index.css'
import '../css/app.css'
import '../css/directory.css'

createInertiaApp({
    resolve: (name) => (name === 'Login' ? Login : Studio),
    setup({ el, App, props }) {
        createRoot(el).render(<App {...props} />)
    },
})
