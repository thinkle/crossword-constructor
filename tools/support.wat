;; Return a 26-bit mask of letters supported at one word position.
;; Memory contains one candidate bitset, then 26 bitsets per position.
(module
  (import "env" "memory" (memory 1))
  (func (export "support") (param $pos i32) (param $bytes i32) (result i32)
    (local $mask i32) (local $letter i32) (local $i i32)
    (loop $letters
      (local.set $i (i32.const 0))
      (block $next
        (loop $scan
          (if (i32.and (i32.load (local.get $i))
                       (i32.load (i32.add (local.get $pos) (local.get $i))))
            (then
              (local.set $mask (i32.or (local.get $mask)
                (i32.shl (i32.const 1) (local.get $letter))))
              (br $next)))
          (local.set $i (i32.add (local.get $i) (i32.const 4)))
          (br_if $scan (i32.lt_u (local.get $i) (local.get $bytes)))))
      (local.set $pos (i32.add (local.get $pos) (local.get $bytes)))
      (local.set $letter (i32.add (local.get $letter) (i32.const 1)))
      (br_if $letters (i32.lt_u (local.get $letter) (i32.const 26))))
    (local.get $mask)))
