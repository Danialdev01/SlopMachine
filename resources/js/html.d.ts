import 'react'

// Interest invokers (interestfor) open a popover="hint" tooltip on hover, focus or long-press.
declare module 'react' {
    interface ButtonHTMLAttributes<T> {
        interestfor?: string
    }
}
