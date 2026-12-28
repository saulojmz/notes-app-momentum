import { motion } from 'motion/react'
import s from './Grain.module.css'

const steps = (e: number) => (n: number) => Math.min(1, Math.max(0, Math.ceil(Math.max(n, 0.001) * e) / e))

/** Animated film grain laid over an image. Parent must be positioned. */
export function Grain({ opacity = 0.08 }: { opacity?: number }) {
  return (
    <div className={s.wrap} aria-hidden="true">
      <motion.div
        className={s.noise}
        style={{ opacity }}
        animate={{
          x: ['0%', '-5%', '-15%', '7%', '-5%', '-15%', '15%', '0%', '3%', '-10%'],
          y: ['0%', '-10%', '5%', '-25%', '25%', '10%', '0%', '15%', '35%', '10%'],
        }}
        transition={{ ease: steps(10), repeat: Infinity, duration: 8 }}
      />
    </div>
  )
}
