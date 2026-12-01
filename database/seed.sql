INSERT INTO products(name,category,description,price,stock,emoji,active,featured)
SELECT * FROM (VALUES
('Audífonos inalámbricos','Tecnología','Audio para acompañarte en tu rutina.',19.99,0,'🎧',TRUE,TRUE),
('Soporte ajustable para celular','Tecnología','Ideal para escritorio y videollamadas.',12.99,0,'📱',TRUE,TRUE),
('Lámpara LED de escritorio','Hogar','Iluminación funcional para tu espacio.',17.99,0,'💡',TRUE,FALSE),
('Organizador multiuso','Hogar','Ayuda a mantener tus espacios organizados.',17.99,0,'🗂️',TRUE,TRUE),
('Removedor de pelusas','Belleza','Accesorio práctico para el cuidado de prendas.',16.99,0,'🧥',TRUE,FALSE),
('Cepillo para mascotas','Mascotas','Accesorio de grooming para perros y gatos.',14.99,0,'🐾',TRUE,TRUE),
('Botella portátil para mascotas','Mascotas','Para llevar agua durante los paseos.',11.99,0,'🐶',TRUE,FALSE),
('Organizador para automóvil','Auto','Accesorio para mantener objetos en su lugar.',18.99,0,'🚗',TRUE,FALSE)
) AS v(name,category,description,price,stock,emoji,active,featured)
WHERE NOT EXISTS (SELECT 1 FROM products LIMIT 1);
