use tauri::image::Image;

pub const ICON_SIZE: u32 = 32;
const BASE_TRAY_PNG: &[u8] = include_bytes!("../icons/32x32.png");

/// Formata o texto do badge de acordo com a regra de legibilidade 16x16/32x32 do Windows:
/// 0 -> None (sem badge), 1..=9 -> "1".."9", >= 10 -> "9+"
pub fn format_badge_label(count: u32) -> Option<String> {
    match count {
        0 => None,
        1..=9 => Some(count.to_string()),
        _ => Some("9+".to_string()),
    }
}

fn set_pixel(buf: &mut [u8], x: i32, y: i32, rgba: [u8; 4]) {
    if x < 0 || y < 0 || x >= ICON_SIZE as i32 || y >= ICON_SIZE as i32 {
        return;
    }
    let idx = ((y as u32 * ICON_SIZE + x as u32) * 4) as usize;
    buf[idx] = rgba[0];
    buf[idx + 1] = rgba[1];
    buf[idx + 2] = rgba[2];
    buf[idx + 3] = rgba[3];
}

/// Desenha uma setinha verde pequena (#30D158) para baixo no canto inferior direito
/// para indicar atualizacao disponivel sem atrapalhar o icone principal nem o badge superior.
fn draw_green_update_arrow(buf: &mut [u8]) {
    let dark_outline = [18, 22, 28, 235];
    let green = [48, 209, 88, 255]; // #30D158

    // Fundo circular sutil (r=6 em cx=25, cy=25)
    let cx = 25i32;
    let cy = 25i32;
    for dy in -6..=6 {
        for dx in -6..=6 {
            if dx * dx + dy * dy <= 36 {
                set_pixel(buf, cx + dx, cy + dy, dark_outline);
            }
        }
    }

    // Haste vertical da seta (x: 24..=26, y: 21..=25)
    for y in 21..=25 {
        for x in 24..=26 {
            set_pixel(buf, x, y, green);
        }
    }
    // Ponta da seta para baixo
    for x in 22..=28 {
        set_pixel(buf, x, 26, green);
    }
    for x in 23..=27 {
        set_pixel(buf, x, 27, green);
    }
    for x in 24..=26 {
        set_pixel(buf, x, 28, green);
    }
    set_pixel(buf, 25, 29, green);
}

/// Carrega o icone oficial 32x32 RGBA do app (Google Glass Fusion 22),
/// desenha o badge vermelho (#FF453A) no canto superior direito se count > 0,
/// e desenha a setinha verde para baixo no canto inferior direito se has_update == true.
pub fn render_tray_icon_rgba(count: u32, has_update: bool) -> Vec<u8> {
    let mut buf = if let Ok(img) = Image::from_bytes(BASE_TRAY_PNG) {
        let mut raw = img.rgba().to_vec();
        raw.resize((ICON_SIZE * ICON_SIZE * 4) as usize, 0);
        raw
    } else {
        vec![0u8; (ICON_SIZE * ICON_SIZE * 4) as usize]
    };

    if let Some(label) = format_badge_label(count) {
        let cx = 22i32;
        let cy = 9i32;
        let radius_sq = 81i32; // r = 9px (visivel em 16x16 e 32x32)
        let badge_red = [255, 69, 58, 255]; // #FF453A
        let white = [255, 255, 255, 255];

        for dy in -9..=9 {
            for dx in -9..=9 {
                if dx * dx + dy * dy <= radius_sq {
                    set_pixel(&mut buf, cx + dx, cy + dy, badge_red);
                }
            }
        }

        draw_badge_text(&mut buf, &label, cx, cy, white);
    }

    if has_update {
        draw_green_update_arrow(&mut buf);
    }

    buf
}

/// Bitmap font compacto 3x5 para digitos 1-9 e '+'
fn glyph_3x5(ch: char) -> [u8; 15] {
    match ch {
        '1' => [0,1,0, 1,1,0, 0,1,0, 0,1,0, 1,1,1],
        '2' => [1,1,1, 0,0,1, 1,1,1, 1,0,0, 1,1,1],
        '3' => [1,1,1, 0,0,1, 1,1,1, 0,0,1, 1,1,1],
        '4' => [1,0,1, 1,0,1, 1,1,1, 0,0,1, 0,0,1],
        '5' => [1,1,1, 1,0,0, 1,1,1, 0,0,1, 1,1,1],
        '6' => [1,1,1, 1,0,0, 1,1,1, 1,0,1, 1,1,1],
        '7' => [1,1,1, 0,0,1, 0,0,1, 0,1,0, 0,1,0],
        '8' => [1,1,1, 1,0,1, 1,1,1, 1,0,1, 1,1,1],
        '9' => [1,1,1, 1,0,1, 1,1,1, 0,0,1, 1,1,1],
        '+' => [0,0,0, 0,1,0, 1,1,1, 0,1,0, 0,0,0],
        _ => [0; 15],
    }
}

fn draw_badge_text(buf: &mut [u8], label: &str, cx: i32, cy: i32, color: [u8; 4]) {
    let chars: Vec<char> = label.chars().collect();
    if chars.len() == 1 {
        // Digito unico 2x (6x10 px) para ficar nitido mesmo quando o Windows reduz para 16x16
        let g = glyph_3x5(chars[0]);
        let start_x = cx - 3;
        let start_y = cy - 5;
        for row in 0..5 {
            for col in 0..3 {
                if g[(row * 3 + col) as usize] == 1 {
                    let px = start_x + col * 2;
                    let py = start_y + row * 2;
                    set_pixel(buf, px, py, color);
                    set_pixel(buf, px + 1, py, color);
                    set_pixel(buf, px, py + 1, color);
                    set_pixel(buf, px + 1, py + 1, color);
                }
            }
        }
        return;
    }

    // "9+" em 3x5 espacado
    let total_w = (chars.len() as i32) * 3 + ((chars.len() as i32 - 1).max(0));
    let start_x = cx - total_w / 2;
    let start_y = cy - 2;

    for (i, ch) in chars.iter().enumerate() {
        let g = glyph_3x5(*ch);
        let ox = start_x + (i as i32) * 4;
        for row in 0..5 {
            for col in 0..3 {
                if g[(row * 3 + col) as usize] == 1 {
                    set_pixel(buf, ox + col, start_y + row, color);
                }
            }
        }
    }
}

pub fn build_tray_image(count: u32, has_update: bool) -> Image<'static> {
    let rgba = render_tray_icon_rgba(count, has_update);
    Image::new_owned(rgba, ICON_SIZE, ICON_SIZE)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tc_08_badge_label_formatting() {
        assert_eq!(format_badge_label(0), None);
        assert_eq!(format_badge_label(1), Some("1".to_string()));
        assert_eq!(format_badge_label(9), Some("9".to_string()));
        assert_eq!(format_badge_label(10), Some("9+".to_string()));
        assert_eq!(format_badge_label(42), Some("9+".to_string()));
    }

    #[test]
    fn tc_08_tray_icon_rgba_renders_badge_only_when_unread() {
        let clean = render_tray_icon_rgba(0, false);
        assert_eq!(clean.len(), (ICON_SIZE * ICON_SIZE * 4) as usize);

        let with_badge = render_tray_icon_rgba(3, false);
        assert_eq!(with_badge.len(), (ICON_SIZE * ICON_SIZE * 4) as usize);

        let idx = ((3 * ICON_SIZE + 24) * 4) as usize;
        assert_eq!(with_badge[idx], 255);
        assert_eq!(with_badge[idx + 1], 69);
        assert_eq!(with_badge[idx + 2], 58);

        assert!(clean[idx] != 255 || clean[idx + 1] != 69 || clean[idx + 2] != 58);
    }

    #[test]
    fn tc_08_tray_icon_draws_green_update_arrow() {
        let with_update = render_tray_icon_rgba(0, true);
        // Pixel central da ponta da seta verde (x=25, y=27) -> #30D158 (48, 209, 88)
        let idx = ((27 * ICON_SIZE + 25) * 4) as usize;
        assert_eq!(with_update[idx], 48);
        assert_eq!(with_update[idx + 1], 209);
        assert_eq!(with_update[idx + 2], 88);
    }
}
