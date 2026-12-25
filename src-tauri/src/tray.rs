use tauri::image::Image;

pub const ICON_SIZE: u32 = 32;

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

const BASE_TRAY_PNG: &[u8] = include_bytes!("../icons/32x32.png");

/// Carrega o icone oficial 32x32 RGBA do app (Google Glass Fusion 22) e,
/// se count > 0, desenha o badge vermelho (#FF453A) no canto superior direito.
pub fn render_tray_icon_rgba(count: u32) -> Vec<u8> {
    let mut buf = if let Ok(img) = Image::from_bytes(BASE_TRAY_PNG) {
        let mut raw = img.rgba().to_vec();
        raw.resize((ICON_SIZE * ICON_SIZE * 4) as usize, 0);
        raw
    } else {
        vec![0u8; (ICON_SIZE * ICON_SIZE * 4) as usize]
    };

    // Badge vermelho #FF453A no canto superior direito se count > 0
    if let Some(label) = format_badge_label(count) {
        let cx = 24i32;
        let cy = 8i32;
        let radius_sq = 49i32; // r = 7px
        let badge_red = [255, 69, 58, 255]; // #FF453A
        let white = [255, 255, 255, 255];

        for dy in -7..=7 {
            for dx in -7..=7 {
                if dx * dx + dy * dy <= radius_sq {
                    set_pixel(&mut buf, cx + dx, cy + dy, badge_red);
                }
            }
        }

        draw_badge_text(&mut buf, &label, cx, cy, white);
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

pub fn build_tray_image(count: u32) -> Image<'static> {
    let rgba = render_tray_icon_rgba(count);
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
        let clean = render_tray_icon_rgba(0);
        assert_eq!(clean.len(), (ICON_SIZE * ICON_SIZE * 4) as usize);

        let with_badge = render_tray_icon_rgba(3);
        assert_eq!(with_badge.len(), (ICON_SIZE * ICON_SIZE * 4) as usize);

        // Verifica pixel vermelho (#FF453A) dentro da area do badge no canto superior direito (x=24, y=3)
        let idx = ((3 * ICON_SIZE + 24) * 4) as usize;
        assert_eq!(with_badge[idx], 255);
        assert_eq!(with_badge[idx + 1], 69);
        assert_eq!(with_badge[idx + 2], 58);

        // No icone limpo, esse pixel do canto superior direito nao deve ter o vermelho #FF453A do badge
        assert!(clean[idx] != 255 || clean[idx + 1] != 69 || clean[idx + 2] != 58);
    }
}
